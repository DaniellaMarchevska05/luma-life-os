import asyncio
import hashlib
import re
import time
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import quote, urlencode

import httpx
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue import CATALOGUE, FAMILY_ALIASES, ITEM_FAMILIES, ITEM_IMAGES
from app.config import Settings
from app.db import Document, Record, index_record
from app.models import Event, Task


async def request_json(
    client: httpx.AsyncClient, method: str, url: str, **kwargs: Any
) -> dict[str, Any]:
    """Retry reads/searches only; never retry remote mutation side effects."""
    for attempt in range(3):
        try:
            response = await client.request(method, url, **kwargs)
            response.raise_for_status()
            result: dict[str, Any] = response.json()
            return result
        except (httpx.TimeoutException, httpx.NetworkError, httpx.HTTPStatusError) as exc:
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code not in (
                429,
                500,
                502,
                503,
                504,
            ):
                raise
            if attempt == 2:
                raise
            await asyncio.sleep(0.15 * 2**attempt)
    raise RuntimeError("unreachable")


class Providers:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.http = httpx.AsyncClient(timeout=httpx.Timeout(4), follow_redirects=False)
        self.weather_cache: dict[str, tuple[float, dict[str, Any]]] = {}

    def statuses(self) -> list[dict[str, str]]:
        s = self.settings
        return [
            {
                "id": "google",
                "name": "Google Calendar",
                "status": "connected" if s.google_access_token else "not_configured",
                "description": "Read-only calendar import; configured credentials are verified on sync.",
            },
            {
                "id": "notion",
                "name": "Notion",
                "status": "connected" if s.notion_token else "not_configured",
                "description": "Read-only accessible page search and retrieval index; credentials verified on sync.",
            },
            {
                "id": "openai",
                "name": "OpenAI",
                "status": "connected" if s.openai_api_key else "not_configured",
                "description": "Structured assistant and realtime voice when credentials are configured.",
            },
        ]

    async def weather(self, city: str) -> dict[str, Any]:
        cached = self.weather_cache.get(city)
        if cached and cached[0] > time.monotonic():
            return cached[1]
        try:
            if city.lower() in ("prague", "praha"):
                latitude, longitude = 50.0755, 14.4378
            else:
                geo = await request_json(
                    self.http,
                    "GET",
                    "https://geocoding-api.open-meteo.com/v1/search",
                    params={"name": city, "count": 1},
                )
                place = geo["results"][0]
                latitude, longitude = place["latitude"], place["longitude"]
            data = await request_json(
                self.http,
                "GET",
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": latitude,
                    "longitude": longitude,
                    "current": "temperature_2m,weather_code",
                    "timezone": "auto",
                },
            )
            current = data["current"]
            code = current["weather_code"]
            condition = (
                "Clear"
                if code == 0
                else "Partly cloudy"
                if code <= 3
                else "Foggy"
                if code < 50
                else "Rainy"
                if code < 70
                else "Snowy"
                if code < 80
                else "Showers"
                if code < 95
                else "Thunderstorms"
            )
            result = {
                "temperature": current["temperature_2m"],
                "condition": condition,
                "city": city,
                "source": "live",
            }
            self.weather_cache[city] = (time.monotonic() + 600, result)
            return result
        except (httpx.HTTPError, KeyError, IndexError, ValueError):
            return {
                "temperature": None,
                "condition": "Weather unavailable",
                "city": city,
                "source": "unavailable",
            }

    async def sync_google(self, db: AsyncSession) -> dict[str, Any]:
        if not self.settings.google_access_token:
            return {"status": "not_configured", "imported": 0}
        calendar = quote(self.settings.google_calendar_id, safe="")
        params: dict[str, Any] = {
            "singleEvents": "true",
            "maxResults": 250,
            "timeMin": datetime.now(UTC).isoformat(),
            "timeMax": (datetime.now(UTC) + timedelta(days=90)).isoformat(),
        }
        count = 0
        for _ in range(20):
            data = await request_json(
                self.http,
                "GET",
                f"https://www.googleapis.com/calendar/v3/calendars/{calendar}/events",
                params=params,
                headers={"Authorization": f"Bearer {self.settings.google_access_token}"},
            )
            for item in data.get("items", []):
                ident = "google-" + item["id"]
                row = await db.get(Record, ident)
                if item.get("status") == "cancelled":
                    if row:
                        await db.delete(row)
                        await db.execute(delete(Document).where(Document.id == ident))
                    continue

                def event_time(value: dict[str, str]) -> str:
                    return value.get("dateTime") or value["date"] + "T00:00:00+00:00"

                event = Event(
                    title=item.get("summary") or "Untitled event",
                    start=datetime.fromisoformat(event_time(item["start"])),
                    end=datetime.fromisoformat(event_time(item["end"])),
                    source="google",
                    color="#c9d4b8",
                )
                if row:
                    row.data = event.model_dump(mode="json")
                else:
                    row = Record(id=ident, collection="events", data=event.model_dump(mode="json"))
                    db.add(row)
                await index_record(db, row)
                count += 1
            if not data.get("nextPageToken"):
                break
            params["pageToken"] = data["nextPageToken"]
        return {
            "status": "connected",
            "imported": count,
            "direction": "read_only",
            "window_days": 90,
        }

    async def sync_notion(self, db: AsyncSession) -> dict[str, Any]:
        if not self.settings.notion_token:
            return {"status": "not_configured", "imported": 0}
        headers = {
            "Authorization": f"Bearer {self.settings.notion_token}",
            "Notion-Version": "2022-06-28",
        }
        body: dict[str, Any] = {"page_size": 100, "filter": {"value": "page", "property": "object"}}
        count = 0
        from app.db import embed

        for _ in range(10):
            data = await request_json(
                self.http, "POST", "https://api.notion.com/v1/search", headers=headers, json=body
            )
            for item in data.get("results", []):
                if self.settings.notion_database_id and item.get("parent", {}).get(
                    "database_id", ""
                ).replace("-", "") != self.settings.notion_database_id.replace("-", ""):
                    continue
                titles = [
                    p for p in item.get("properties", {}).values() if p.get("type") == "title"
                ]
                title = " ".join(
                    t.get("plain_text", "") for p in titles for t in p.get("title", [])
                )
                blocks = await request_json(
                    self.http,
                    "GET",
                    f"https://api.notion.com/v1/blocks/{quote(item['id'], safe='')}/children",
                    headers=headers,
                    params={"page_size": 100},
                )
                content = (
                    title
                    + "\n"
                    + "\n".join(
                        " ".join(
                            t.get("plain_text", "")
                            for t in b.get(b.get("type", ""), {}).get("rich_text", [])
                        )
                        for b in blocks.get("results", [])
                    )
                )
                ident = "notion-" + item["id"]
                doc = await db.get(Document, ident)
                if doc:
                    doc.content, doc.embedding = content[:30000], embed(content[:30000])
                else:
                    db.add(
                        Document(
                            id=ident, content=content[:30000], embedding=embed(content[:30000])
                        )
                    )
                if self.settings.notion_database_id:
                    properties = item.get("properties", {})
                    status_values = [
                        p.get("status", {}).get("name", "")
                        for p in properties.values()
                        if p.get("type") == "status" and p.get("status")
                    ]
                    checkboxes = [
                        p.get("checkbox", False)
                        for p in properties.values()
                        if p.get("type") == "checkbox"
                    ]
                    dates = [
                        p["date"]["start"][:10]
                        for p in properties.values()
                        if p.get("type") == "date" and p.get("date")
                    ]
                    task = Task.model_validate(
                        {
                            "title": title or "Untitled Notion task",
                            "completed": any(checkboxes)
                            or any(
                                v.casefold() in ("done", "complete", "completed")
                                for v in status_values
                            ),
                            "due_date": dates[0] if dates else None,
                            "category": "Notion",
                        }
                    )
                    task_id = "notion-task-" + item["id"]
                    record = await db.get(Record, task_id)
                    if record:
                        record.data = task.model_dump(mode="json")
                    else:
                        record = Record(
                            id=task_id, collection="tasks", data=task.model_dump(mode="json")
                        )
                        db.add(record)
                    await index_record(db, record)
                count += 1
            if not data.get("has_more"):
                break
            body["start_cursor"] = data["next_cursor"]
        return {
            "status": "connected",
            "imported": count,
            "direction": "read_only",
            "scope": "accessible pages; first 100 top-level blocks per page",
            "tasks_imported": count if self.settings.notion_database_id else 0,
        }


def product_family(text: str) -> str | None:
    words = " " + " ".join(re.findall(r"\w+", text.lower())) + " "
    for family, aliases in FAMILY_ALIASES.items():
        if any(f" {alias} " in words for alias in aliases):
            return family
    return None


async def shopping(db: AsyncSession, wish_id: str | None = None) -> list[dict[str, Any]]:
    statement = select(Record).where(Record.collection == "wishlist").order_by(Record.id)
    if wish_id is not None:
        statement = statement.where(Record.id == wish_id)
    rows = (await db.scalars(statement)).all()
    day = datetime.now(UTC).date().isoformat()
    results: list[dict[str, Any]] = []
    for wish in rows:
        title, query = str(wish.data["title"]), str(wish.data["query"])
        family = product_family(query) or product_family(title)
        words = set(re.findall(r"\w+", f"{title} {query}".lower()))
        festive = bool(words & {"christmas", "xmas"})
        budget = wish.data.get("max_price")
        ranked: list[tuple[float, dict[str, Any]]] = []
        for item in CATALOGUE:
            item_id = str(item["id"])
            if family is None or ITEM_FAMILIES[item_id] != family:
                continue
            searchable = set(
                re.findall(r"\w+", f"{item['title']} {item['brand']} {item['tags']}".lower())
            )
            if festive and not searchable & {"christmas", "xmas"}:
                continue
            affordable = budget is None or float(str(item["price"])) <= budget
            score = len(words & searchable) * 3 + (2 if affordable else -2)
            daily = (
                int(hashlib.sha256(f"{day}:{wish.id}:{item_id}".encode()).hexdigest()[:8], 16)
                / 0xFFFFFFFF
            )
            budget_reason = (
                "No budget set."
                if budget is None
                else f"{'Within' if affordable else 'Above'} your €{budget:g} budget."
            )
            photo = ITEM_IMAGES.get(item_id)
            result = {
                "id": f"catalogue-{wish.id}-{item_id}",
                "wishlist_id": wish.id,
                "wishlist_title": title,
                "query": query,
                "title": f"{item['brand']} · {item['title']}",
                "price": item["price"],
                "currency": "EUR",
                "source": "Sample secondhand catalogue",
                "url": "https://www.vinted.cz/catalog?" + urlencode({"search_text": query}),
                "image": "/art/shopping-samples.png" if photo else None,
                "image_index": photo[0] if photo else None,
                "image_alt": photo[1] if photo else "",
                "reason": f"Matches {title}. {budget_reason} Sample condition: {item['condition']}. Illustrative price; search Vinted for current listings.",
                "is_demo": True,
            }
            ranked.append((score + daily, result))
        ranked.sort(key=lambda pair: pair[0], reverse=True)
        results.extend(item for _, item in ranked)
    return results

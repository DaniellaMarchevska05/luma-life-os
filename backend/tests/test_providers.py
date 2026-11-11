import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.config import Settings
from app.main import create_app


def test_google_pagination_and_idempotent_import(client: TestClient) -> None:
    client.app.state.settings.google_access_token = "test-token"
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.headers["authorization"] == "Bearer test-token"
        page = request.url.params.get("pageToken")
        return httpx.Response(
            200,
            json={
                "items": [
                    {
                        "id": "b" if page else "a",
                        "summary": "Calendar fixture",
                        "start": {"dateTime": "2026-11-12T10:00:00+01:00"},
                        "end": {"dateTime": "2026-11-12T11:00:00+01:00"},
                    }
                ],
                **({} if page else {"nextPageToken": "page2"}),
            },
        )

    client.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    for _ in range(2):
        response = client.post("/api/integrations/google/sync")
        assert response.status_code == 200, response.text
        assert response.json()["imported"] == 2
    assert len(calls) == 4
    events = [e for e in client.get("/api/state").json()["events"] if e["source"] == "google"]
    assert len(events) == 2
    assert events[0]["color"] == "#c9d4b8"


def test_google_failure_rolls_back_partial_import(client: TestClient) -> None:
    client.app.state.settings.google_access_token = "test-token"
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if request.url.params.get("pageToken"):
            return httpx.Response(503)
        return httpx.Response(
            200,
            json={
                "items": [
                    {
                        "id": "rollback",
                        "summary": "Should rollback",
                        "start": {"date": "2026-11-12"},
                        "end": {"date": "2026-11-13"},
                    }
                ],
                "nextPageToken": "fail",
            },
        )

    client.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    assert client.post("/api/integrations/google/sync").status_code == 502
    assert calls == 4  # initial page + three retries
    assert not any(e["id"] == "google-rollback" for e in client.get("/api/state").json()["events"])


def test_notion_task_and_retrieval_import(client: TestClient) -> None:
    client.app.state.settings.notion_token = "test-token"
    client.app.state.settings.notion_database_id = "database-1"

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/search":
            return httpx.Response(
                200,
                json={
                    "results": [
                        {
                            "id": "page1",
                            "parent": {"database_id": "database-1"},
                            "properties": {
                                "Name": {
                                    "type": "title",
                                    "title": [{"plain_text": "Read imported note"}],
                                },
                                "Status": {"type": "status", "status": {"name": "Done"}},
                                "Due": {"type": "date", "date": {"start": "2026-11-14"}},
                            },
                        }
                    ],
                    "has_more": False,
                },
            )
        return httpx.Response(
            200,
            json={
                "results": [
                    {
                        "type": "paragraph",
                        "paragraph": {"rich_text": [{"plain_text": "Heliotrope garden notes"}]},
                    }
                ]
            },
        )

    client.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    result = client.post("/api/integrations/notion/sync")
    assert result.status_code == 200, result.text
    assert result.json()["tasks_imported"] == 1
    task = next(
        t for t in client.get("/api/state").json()["tasks"] if t["id"] == "notion-task-page1"
    )
    assert task["completed"] is True and task["due_date"] == "2026-11-14"
    found = client.post("/api/assistant/chat", json={"message": "find Heliotrope"}).json()
    assert "Heliotrope" in found["message"]


def test_weather_cache_and_failure(client: TestClient) -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={"current": {"temperature_2m": 12.5, "weather_code": 2}})

    client.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    assert client.get("/api/weather").json()["source"] == "live"
    assert client.get("/api/weather").json()["temperature"] == 12.5
    assert calls == 1
    client.app.state.providers.weather_cache.clear()
    client.app.state.providers.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(400))
    )
    assert client.get("/api/weather").json()["source"] == "unavailable"


@pytest.mark.parametrize("failure", ["invalid", "timeout"])
def test_live_model_failure_is_honest(client: TestClient, failure: str) -> None:
    parse = AsyncMock(return_value=SimpleNamespace(output_parsed=None))
    if failure == "timeout":
        parse.side_effect = TimeoutError()
    client.app.state.assistant.client = SimpleNamespace(
        responses=SimpleNamespace(parse=parse), close=AsyncMock()
    )
    before = client.get("/api/state").json()
    response = client.post("/api/assistant/chat", json={"message": "Add an event"})
    assert response.status_code == 502
    assert client.get("/api/state").json() == before


def test_websocket_unauthorized(tmp_path: Path) -> None:
    with TestClient(
        create_app(Settings(database_url=f"sqlite+aiosqlite:///{tmp_path}/ws.db", _env_file=None))
    ) as client:
        for origin in ("http://localhost:5173", "https://evil.test"):
            with (
                pytest.raises(WebSocketDisconnect) as exc,
                client.websocket_connect("/api/voice", headers={"origin": origin}),
            ):
                pass
            assert exc.value.code == 1008


def test_shopping_personalization_and_daily_stability(client: TestClient) -> None:
    first = client.get("/api/shopping/recommendations").json()
    assert first and all(x["is_demo"] for x in first)
    assert first == client.get("/api/shopping/recommendations").json()
    assert any(word in first[0]["title"].lower() for word in ("mug", "lamp", "cup"))
    wish = client.post(
        "/api/wishlist",
        json={
            "title": "Dusty rose knit cardigan",
            "query": "dusty rose cardigan knit sweater",
            "max_price": 40,
            "category": "Clothing",
        },
    )
    updated = client.get(
        "/api/shopping/recommendations", params={"wish_id": wish.json()["id"]}
    ).json()
    assert updated and all("cardigan" in item["title"].lower() for item in updated)


def test_live_structured_plan_approval(client: TestClient) -> None:
    from app.assistant import Plan

    parse = AsyncMock(
        return_value=SimpleNamespace(
            output_parsed=Plan(
                tool="create_item",
                text="Tea",
                collection="events",
                data_json=json.dumps(
                    {
                        "title": "Tea",
                        "start": "2026-11-12T10:00:00+01:00",
                        "end": "2026-11-12T11:00:00+01:00",
                    }
                ),
            ),
            usage=SimpleNamespace(input_tokens=100, output_tokens=40),
        )
    )
    client.app.state.assistant.client = SimpleNamespace(
        responses=SimpleNamespace(parse=parse), close=AsyncMock()
    )
    response = client.post("/api/assistant/chat", json={"message": "Schedule tea"}).json()
    assert response["mode"] == "live" and response["approval"] and not response["actions"]
    approved = client.post(
        "/api/assistant/approve", json={"approval_id": response["approval"]["id"], "approved": True}
    ).json()
    assert approved["actions"][0]["result"]["collection"] == "events"
    assert parse.call_args.kwargs["store"] is False

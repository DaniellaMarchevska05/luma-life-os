import json
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Record, index_record, now, uid
from app.models import COLLECTIONS, Action

MUTATING_TOOLS = {
    "add_task",
    "complete_task",
    "delete_task",
    "create_item",
    "update_item",
    "checkin_habit",
}


async def validate_item(
    db: AsyncSession,
    tool: str,
    collection: str | None,
    data_json: str | None,
    target_id: str | None,
    title: str,
) -> tuple[str | None, dict[str, Any] | None, dict[str, Any]]:
    if collection not in COLLECTIONS:
        raise HTTPException(422, "A supported collection is required")
    try:
        payload = json.loads(data_json or "{}")
    except json.JSONDecodeError:
        raise HTTPException(422, "Tool data must be a JSON object") from None
    if not isinstance(payload, dict):
        raise HTTPException(422, "Tool data must be a JSON object")
    if tool == "create_item":
        validated = COLLECTIONS[collection].model_validate(payload).model_dump(mode="json")
        if collection == "events" and validated["source"] != "local":
            raise HTTPException(422, "Assistant may only create local events")
        return None, None, validated
    if target_id:
        row = await db.get(Record, target_id)
        matches = [row] if row and row.collection == collection else []
    else:
        rows = (await db.scalars(select(Record).where(Record.collection == collection))).all()
        matches = [r for r in rows if r.data.get("title", "").casefold() == title.casefold()]
    if len(matches) != 1:
        raise HTTPException(422, "Use a title or ID matching exactly one saved item")
    row = matches[0]
    if collection == "events" and row.data["source"] == "google":
        raise HTTPException(422, "Imported Google events are read-only to the assistant")
    if tool == "checkin_habit":
        if collection != "habits" or set(payload) - {"date"}:
            raise HTTPException(422, "Habit check-in accepts only date")
        day = payload.get("date", str(datetime.now(ZoneInfo("Europe/Prague")).date()))
        payload = {"days": sorted(set(row.data["days"]) | {day})}
    validated = (
        COLLECTIONS[collection].model_validate({**row.data, **payload}).model_dump(mode="json")
    )
    return row.id, dict(row.data), validated


async def execute_item(
    db: AsyncSession,
    tool: str,
    collection: str | None,
    data_json: str | None,
    target_id: str | None,
    title: str,
) -> tuple[str, list[Action]]:
    ident, _, validated = await validate_item(db, tool, collection, data_json, target_id, title)
    if tool == "create_item":
        row = Record(id=uid(), collection=collection or "", data=validated)
        db.add(row)
        verb = "Created"
    else:
        existing = await db.get(Record, ident)
        assert existing is not None
        row = existing
        row.data = validated
        row.updated_at = now()
        verb = "Updated"
    await index_record(db, row)
    return f"{verb} {collection}: {validated.get('title', row.id)}", [
        Action(
            tool=tool,
            status="completed",
            result={"collection": collection, "id": row.id, **validated},
        )
    ]

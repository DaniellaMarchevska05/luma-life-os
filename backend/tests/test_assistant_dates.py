from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.assistant import Plan
from app.config import Settings
from app.main import create_app


def test_daily_summary_uses_local_day_and_excludes_future_priorities(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.assistant.now", lambda: "2026-11-11T23:30:00+00:00")
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/dates.db",
        demo_mode=True,
        seed_demo_data=False,
        app_timezone="Europe/Prague",
        _env_file=None,
    )
    with TestClient(create_app(settings)) as client:
        for title, due in [("Due locally today", "2026-11-12"), ("Future priority", "2026-11-13")]:
            assert (
                client.post("/api/tasks", json={"title": title, "due_date": due}).status_code == 201
            )
        for title, start, end in [
            ("After local midnight", "2026-11-11T23:15:00Z", "2026-11-12T00:00:00Z"),
            ("Ended at local midnight", "2026-11-11T22:00:00Z", "2026-11-11T23:00:00Z"),
            ("Tomorrow", "2026-11-12T23:30:00Z", "2026-11-13T00:30:00Z"),
        ]:
            assert (
                client.post(
                    "/api/events", json={"title": title, "start": start, "end": end}
                ).status_code
                == 201
            )
        result = client.post("/api/assistant/chat", json={"message": "plan my day"}).json()
        assert "2026-11-12 (Europe/Prague)" in result["message"]
        assert "Due locally today" in result["message"]
        assert "Future priority" not in result["message"]
        assert result["actions"][0]["result"] == {
            "open_tasks": 2,
            "events_today": 1,
            "date": "2026-11-12",
        }


def test_live_planning_receives_local_time(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.assistant.now", lambda: "2026-11-11T23:30:00+00:00")
    parse = AsyncMock(
        return_value=SimpleNamespace(output_parsed=Plan(tool="answer", text="Ready"), usage=None)
    )
    client.app.state.assistant.client = SimpleNamespace(
        responses=SimpleNamespace(parse=parse), close=AsyncMock()
    )
    result = client.post("/api/assistant/chat", json={"message": "What day is it?"})
    assert result.status_code == 200
    context = parse.call_args.kwargs["input"]
    assert "2026-11-12T00:30:00+01:00" in context
    assert "Europe/Prague" in context
    assert parse.call_args.kwargs["store"] is False


def test_invalid_timezone_rejected() -> None:
    with pytest.raises(ValidationError, match="valid IANA timezone"):
        Settings(app_timezone="not/a-zone", _env_file=None)


def test_live_task_payload_is_saved_instead_of_model_narration(client: TestClient) -> None:
    import json

    task = {"title": "Exact requested title", "priority": "high", "due_date": "2026-12-01"}
    parse = AsyncMock(
        return_value=SimpleNamespace(
            output_parsed=Plan(
                tool="add_task",
                text="Adding your requested task now.",
                collection="tasks",
                data_json=json.dumps(task),
            ),
            usage=None,
        )
    )
    client.app.state.assistant.client = SimpleNamespace(
        responses=SimpleNamespace(parse=parse), close=AsyncMock()
    )
    response = client.post("/api/assistant/chat", json={"message": "Add the task"})
    assert response.status_code == 200
    proposed = response.json()
    assert proposed["approval"] and proposed["actions"] == []
    assert "Adding your requested task now." not in proposed["approval"]["summary"]
    assert not any(t["title"] == task["title"] for t in client.get("/api/state").json()["tasks"])
    approved = client.post(
        "/api/assistant/approve", json={"approval_id": proposed["approval"]["id"], "approved": True}
    )
    assert approved.status_code == 200
    saved = approved.json()["actions"][0]["result"]
    assert all(saved[field] == value for field, value in task.items())
    assert not any(
        t["title"] == "Adding your requested task now."
        for t in client.get("/api/state").json()["tasks"]
    )

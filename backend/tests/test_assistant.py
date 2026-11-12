import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.assistant import Assistant, demo_plan
from app.config import Settings
from app.db import Database
from app.main import create_app
from app.seed import seed


@pytest.mark.parametrize(
    "case", json.loads((Path(__file__).parent / "fixtures/ai_evals.json").read_text())
)
def test_eval_fixture(client: TestClient, case: dict[str, object]) -> None:
    assert demo_plan(str(case["message"])).tool == case["tool"]
    response = client.post("/api/assistant/chat", json={"message": case["message"]})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["mode"] == "demo"
    assert bool(result["approval"]) is case["approval"]
    if case["tool"] != "answer":
        assert result["actions"][0]["status"] == "completed"


def test_approval_durable_replay(tmp_path: Path) -> None:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/approvals.db", demo_mode=True, _env_file=None
    )
    with TestClient(create_app(settings)) as client:
        task = client.post("/api/tasks", json={"title": "Delete exactly once"}).json()
        result = client.post(
            "/api/assistant/chat", json={"message": "delete task: Delete exactly once"}
        ).json()
        assert result["actions"] == []
        approval = result["approval"]["id"]
        assert task in client.get("/api/state").json()["tasks"]
    with TestClient(create_app(settings)) as client:
        first = client.post(
            "/api/assistant/approve", json={"approval_id": approval, "approved": True}
        )
        assert first.status_code == 200, first.text
        replay = client.post(
            "/api/assistant/approve", json={"approval_id": approval, "approved": True}
        )
        assert first.json() == replay.json()
        assert task not in client.get("/api/state").json()["tasks"]
        history = client.get(f"/api/assistant/conversations/{result['conversation_id']}").json()
        assert len(history["messages"]) == 3


def test_stale_approval_and_rejection(client: TestClient) -> None:
    task = client.get("/api/state").json()["tasks"][0]
    result = client.post(
        "/api/assistant/chat", json={"message": f"delete task: {task['title']}"}
    ).json()
    client.patch(f"/api/tasks/{task['id']}", json={"completed": True})
    assert (
        client.post(
            "/api/assistant/approve",
            json={"approval_id": result["approval"]["id"], "approved": True},
        ).status_code
        == 409
    )
    rejected = client.post(
        "/api/assistant/approve", json={"approval_id": result["approval"]["id"], "approved": False}
    )
    assert rejected.status_code == 200
    assert rejected.json()["actions"] == []


async def test_voice_commands_always_require_approval(tmp_path: Path) -> None:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/voice.db", demo_mode=True, _env_file=None
    )
    database = Database(settings)
    await database.initialize()
    assistant = Assistant(settings)
    async with database.sessions() as db:
        await seed(db, True)
        await db.commit()
        result = await assistant.chat(
            db, "add sticker: Voice note | Remember this", None, force_approval=True
        )
        assert result.approval is not None
        assert not result.actions
        await db.commit()
        approved = await assistant.approve(db, result.approval.id, True)
        assert approved.actions[0].result["collection"] == "stickers"
        await db.commit()
    await database.engine.dispose()

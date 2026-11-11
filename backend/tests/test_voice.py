import asyncio
import json
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient


class FakeRealtime:
    def __init__(self) -> None:
        self.events: asyncio.Queue[str] = asyncio.Queue()
        self.sent: list[dict[str, Any]] = []

    async def __aenter__(self) -> "FakeRealtime":
        await self.events.put(
            json.dumps(
                {
                    "type": "response.function_call_arguments.done",
                    "name": "app_command",
                    "call_id": "call-1",
                    "arguments": json.dumps({"message": "add task: Voice requested task"}),
                }
            )
        )
        return self

    async def __aexit__(self, *args: object) -> None:
        pass

    async def send(self, raw: str) -> None:
        self.sent.append(json.loads(raw))

    def __aiter__(self) -> "FakeRealtime":
        return self

    async def __anext__(self) -> str:
        return await self.events.get()


def test_voice_app_command_proposes_then_ui_approves(client: TestClient) -> None:
    client.app.state.settings.openai_api_key = "fixture-key"
    upstream = FakeRealtime()
    with (
        patch("app.voice.connect", return_value=upstream),
        client.websocket_connect(
            "/api/voice", headers={"origin": "http://localhost:5173"}
        ) as socket,
    ):
        event = socket.receive_json()
        assert event["type"] == "luma.assistant.result"
        result = event["result"]
        assert result["approval"] and result["actions"] == []
        assert not any(
            t["title"] == "Voice requested task" for t in client.get("/api/state").json()["tasks"]
        )
    approved = client.post(
        "/api/assistant/approve", json={"approval_id": result["approval"]["id"], "approved": True}
    )
    assert approved.status_code == 200
    assert approved.json()["actions"][0]["result"]["title"] == "Voice requested task"
    assert upstream.sent[0]["session"]["tools"][0]["name"] == "app_command"
    assert not any(tool["name"] == "approve" for tool in upstream.sent[0]["session"]["tools"])

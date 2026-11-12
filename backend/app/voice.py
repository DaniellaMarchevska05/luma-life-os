import asyncio
import base64
import binascii
import json
from contextlib import suppress
from typing import Any

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from openai import OpenAIError
from sqlalchemy.exc import OperationalError
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

from app.api import authenticated
from app.db import is_sqlite_busy
from app.models import ChatRequest

router = APIRouter()


@router.websocket("/api/voice")
async def voice(socket: WebSocket) -> None:
    s = socket.app.state.settings
    if socket.headers.get("origin") not in s.origins:
        await socket.close(code=1008)
        return
    async with socket.app.state.database.sessions() as db:
        if not await authenticated(db, socket.cookies.get("luma_session"), s.demo_mode):
            await socket.close(code=1008)
            return
    await socket.accept()
    if not s.openai_api_key:
        await socket.send_json(
            {
                "type": "error",
                "code": "not_configured",
                "message": "Realtime voice needs OPENAI_API_KEY. Browser speech recognition is a separate client fallback.",
            }
        )
        await socket.close(code=1000)
        return
    from urllib.parse import urlencode

    try:
        async with (
            asyncio.timeout(600),
            connect(
                "wss://api.openai.com/v1/realtime?" + urlencode({"model": s.openai_realtime_model}),
                additional_headers={"Authorization": f"Bearer {s.openai_api_key}"},
                open_timeout=10,
                max_size=2**20,
            ) as upstream,
        ):
            await upstream.send(
                json.dumps(
                    {
                        "type": "session.update",
                        "session": {
                            "type": "realtime",
                            "instructions": "You are Luma voice companion. For any application request or saved data query call app_command with the user request verbatim. Never claim a change unless the tool result confirms it. Pending approvals require the user to approve in the UI; you cannot approve them. Do not invent saved data.",
                            "tools": [
                                {
                                    "type": "function",
                                    "name": "app_command",
                                    "description": "Query or propose changes to Luma saved personal data; mutations need UI approval.",
                                    "parameters": {
                                        "type": "object",
                                        "properties": {"message": {"type": "string"}},
                                        "required": ["message"],
                                        "additionalProperties": False,
                                    },
                                }
                            ],
                            "output_modalities": ["audio"],
                            "audio": {
                                "input": {
                                    "format": {"type": "audio/pcm", "rate": 24000},
                                    "turn_detection": {"type": "server_vad"},
                                },
                                "output": {
                                    "format": {"type": "audio/pcm", "rate": 24000},
                                    "voice": "marin",
                                },
                            },
                        },
                    }
                )
            )

            async def send() -> None:
                while True:
                    raw = await asyncio.wait_for(socket.receive_text(), timeout=60)
                    if len(raw) > 100000:
                        raise ValueError("Audio frame too large")
                    data: dict[str, Any] = json.loads(raw)
                    if not isinstance(data, dict):
                        raise ValueError("Expected a JSON object")
                    event_type = data.get("type")
                    if event_type == "input_audio_buffer.append":
                        audio = data.get("audio", "")
                        if not isinstance(audio, str) or not audio:
                            raise ValueError("Invalid audio")
                        decoded = base64.b64decode(audio, validate=True)
                        if len(decoded) % 2:
                            raise ValueError("PCM16 audio requires even bytes")
                        event = {"type": event_type, "audio": audio}
                    elif event_type in (
                        "input_audio_buffer.commit",
                        "input_audio_buffer.clear",
                        "response.create",
                        "response.cancel",
                    ):
                        event = {"type": event_type}
                    else:
                        raise ValueError("Unsupported client event")
                    await upstream.send(json.dumps(event))

            conversation_id: str | None = None
            handled_calls: set[str] = set()

            async def receive() -> None:
                nonlocal conversation_id
                async for raw in upstream:
                    event = json.loads(raw)
                    if event.get("type") == "response.function_call_arguments.done":
                        call_id = event.get("call_id", "")
                        if call_id in handled_calls:
                            continue
                        handled_calls.add(call_id)
                        if len(handled_calls) > 30:
                            raise ValueError("Voice tool call limit exceeded")
                        try:
                            if event.get("name") != "app_command":
                                raise ValueError("Unknown voice tool")
                            args = json.loads(event.get("arguments", "{}"))
                            payload = ChatRequest.model_validate(args)
                            async with socket.app.state.database.sessions() as db:
                                await socket.app.state.database.lock(db)
                                if not await authenticated(
                                    db, socket.cookies.get("luma_session"), s.demo_mode
                                ):
                                    raise HTTPException(401, "Session expired")
                                result = await socket.app.state.assistant.chat(
                                    db, payload.message, conversation_id, force_approval=True
                                )
                                await db.commit()
                            conversation_id = result.conversation_id
                            output = result.model_dump(mode="json")
                            await socket.send_json(
                                {"type": "luma.assistant.result", "result": output}
                            )
                        except OperationalError as exc:
                            if not is_sqlite_busy(exc):
                                raise
                            output = {
                                "error": "Luma is saving another change. Please try again shortly; this command made no change."
                            }
                        except (HTTPException, ValueError, TimeoutError, OpenAIError):
                            output = {
                                "error": "Application command failed validation or timed out; no change was made."
                            }
                        await upstream.send(
                            json.dumps(
                                {
                                    "type": "conversation.item.create",
                                    "item": {
                                        "type": "function_call_output",
                                        "call_id": call_id,
                                        "output": json.dumps(output),
                                    },
                                }
                            )
                        )
                        await upstream.send(json.dumps({"type": "response.create"}))
                    else:
                        await socket.send_json(event)

            tasks = [asyncio.create_task(send()), asyncio.create_task(receive())]
            try:
                done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for task in done:
                    task.result()
            finally:
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
    except WebSocketDisconnect:
        return
    except (TimeoutError, WebSocketException, OSError, ValueError, binascii.Error):
        with suppress(RuntimeError, WebSocketDisconnect):
            await socket.send_json(
                {
                    "type": "error",
                    "code": "voice_unavailable",
                    "message": "Voice session ended or provider unavailable.",
                }
            )
    finally:
        with suppress(RuntimeError, WebSocketDisconnect):
            await socket.close()

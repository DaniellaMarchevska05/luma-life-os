import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from fastapi.testclient import TestClient
from openai import OpenAIError


def fake_speech(client: TestClient, **kwargs: object) -> AsyncMock:
    create = AsyncMock(**kwargs)
    provider = SimpleNamespace(
        audio=SimpleNamespace(speech=SimpleNamespace(create=create)), close=AsyncMock()
    )
    provider.with_options = Mock(return_value=provider)
    client.app.state.assistant.client = provider
    return create


def test_speech_returns_audio_without_database_writes(client: TestClient) -> None:
    create = fake_speech(client, return_value=SimpleNamespace(content=b"fixture-audio"))
    before = client.get("/api/state").json()
    response = client.post(
        "/api/assistant/speech", json={"text": "Your task is ready for approval."}
    )
    assert response.status_code == 200
    assert response.content == b"fixture-audio"
    assert response.headers["content-type"] == "audio/mpeg"
    assert response.headers["cache-control"] == "no-store"
    assert create.call_args.kwargs["input"] == "Your task is ready for approval."
    assert create.call_args.kwargs["voice"] == "marin"
    assert client.get("/api/state").json() == before


def test_speech_rejects_cross_origin_and_anonymous_requests(client: TestClient) -> None:
    create = fake_speech(client, return_value=SimpleNamespace(content=b"fixture-audio"))
    assert (
        client.post(
            "/api/assistant/speech",
            json={"text": "Hello"},
            headers={"Origin": "https://untrusted.example"},
        ).status_code
        == 403
    )
    client.app.state.settings.demo_mode = False
    assert client.post("/api/assistant/speech", json={"text": "Hello"}).status_code == 401
    create.assert_not_awaited()


def test_speech_missing_provider_and_invalid_text(client: TestClient) -> None:
    assert client.post("/api/assistant/speech", json={"text": "Hello"}).status_code == 409
    for value in ["", " ", "a" * 3001]:
        assert client.post("/api/assistant/speech", json={"text": value}).status_code == 422


def test_speech_provider_failure_is_sanitized(client: TestClient) -> None:
    fake_speech(client, side_effect=OpenAIError("private-provider-detail"))
    response = client.post("/api/assistant/speech", json={"text": "Hello"})
    assert response.status_code == 502
    assert "private-provider-detail" not in response.text


def test_speech_does_not_acquire_workspace_write_lock(client: TestClient) -> None:
    fake_speech(client, return_value=SimpleNamespace(content=b"fixture-audio"))
    lock = AsyncMock(side_effect=AssertionError("Narration must not lock workspace writes"))
    client.app.state.database.lock = lock
    assert client.post("/api/assistant/speech", json={"text": "Hello"}).status_code == 200
    lock.assert_not_awaited()


def test_speech_bounds_concurrent_generation(client: TestClient) -> None:
    create = fake_speech(client, return_value=SimpleNamespace(content=b"fixture-audio"))
    client.app.state.speech_slots = asyncio.Semaphore(0)
    response = client.post("/api/assistant/speech", json={"text": "Hello"})
    assert response.status_code == 429
    create.assert_not_awaited()

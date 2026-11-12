from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.main import create_app


def test_seed_and_crud(client: TestClient) -> None:
    state = client.get("/api/state").json()
    assert set(state) == {
        "tasks",
        "events",
        "habits",
        "books",
        "measurements",
        "workouts",
        "stickers",
        "wishlist",
        "focus_sessions",
        "profile",
    }
    assert state["profile"]["name"] == "Daniella"
    for collection, rows in state.items():
        if collection == "profile":
            continue
        payload = {k: v for k, v in rows[0].items() if k != "id"}
        response = client.post(f"/api/{collection}", json=payload)
        assert response.status_code == 201, response.text
        ident = response.json()["id"]
        assert client.patch(f"/api/{collection}/{ident}", json=payload).status_code == 200
        assert client.delete(f"/api/{collection}/{ident}").status_code == 204
        assert client.patch(f"/api/{collection}/{ident}", json=payload).status_code == 404
    assert client.patch("/api/profile", json={"name": "Dani"}).json()["name"] == "Dani"


def test_validation_and_idempotency(client: TestClient) -> None:
    assert client.post("/api/tasks", json={"title": "Task", "surprise": 1}).status_code == 422
    assert client.post("/api/tasks", json={"title": "   "}).status_code == 422
    assert (
        client.post(
            "/api/events",
            json={"title": "Bad", "start": "2026-10-01T10:00:00", "end": "2026-10-01T11:00:00"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/books", json={"title": "Bad", "author": "A", "pages": 500, "total_pages": 100}
        ).status_code
        == 422
    )
    headers = {"Idempotency-Key": "create-one"}
    one = client.post("/api/tasks", json={"title": "Only once"}, headers=headers)
    two = client.post("/api/tasks", json={"title": "Only once"}, headers=headers)
    assert one.json() == two.json()
    assert (
        client.post("/api/tasks", json={"title": "Different"}, headers=headers).status_code == 409
    )
    habit = client.get("/api/state").json()["habits"][0]
    headers = {"Idempotency-Key": "check-once"}
    a = client.post(
        f"/api/habits/{habit['id']}/checkin", json={"date": "2026-01-01"}, headers=headers
    )
    b = client.post(
        f"/api/habits/{habit['id']}/checkin", json={"date": "2026-01-01"}, headers=headers
    )
    assert a.json() == b.json()


def test_auth_and_origin(tmp_path: Path) -> None:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/auth.db",
        owner_password="long-enough-owner-password",
        _env_file=None,
    )
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/state").status_code == 401
        assert client.get("/api/auth/status").json() == {"authenticated": False, "demo_mode": False}
        assert client.post("/api/auth/login", json={"password": "wrong"}).status_code == 401
        response = client.post("/api/auth/login", json={"password": settings.owner_password})
        assert response.status_code == 200
        assert "httponly" in response.headers["set-cookie"].lower()
        assert client.get("/api/state").status_code == 200
        assert (
            client.post(
                "/api/tasks", json={"title": "CSRF"}, headers={"Origin": "https://evil.test"}
            ).status_code
            == 403
        )
        assert client.post("/api/auth/logout").status_code == 200
        assert client.get("/api/state").status_code == 401
    with pytest.raises(ValidationError):
        Settings(APP_ENV="production", demo_mode=True, _env_file=None)
    with pytest.raises(ValidationError):
        Settings(APP_ENV="production", owner_password="short", _env_file=None)


def test_persistence_restart(tmp_path: Path) -> None:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/restart.db", demo_mode=True, _env_file=None
    )
    with TestClient(create_app(settings)) as client:
        item = client.post("/api/tasks", json={"title": "Persists"}).json()
    with TestClient(create_app(settings)) as client:
        assert item in client.get("/api/state").json()["tasks"]


def test_honest_providers_and_voice(client: TestClient) -> None:
    assert all(x["status"] == "not_configured" for x in client.get("/api/integrations").json())
    for provider in ("google", "notion"):
        assert (
            client.post(f"/api/integrations/{provider}/sync").json()["status"] == "not_configured"
        )
    assert all(
        x["is_demo"] and x["url"].startswith("https://www.vinted.cz/catalog?")
        for x in client.get("/api/shopping/recommendations").json()
    )
    with client.websocket_connect(
        "/api/voice", headers={"origin": "http://localhost:5173"}
    ) as socket:
        assert socket.receive_json()["code"] == "not_configured"


def test_login_rate_limit(tmp_path: Path) -> None:
    with TestClient(
        create_app(
            Settings(database_url=f"sqlite+aiosqlite:///{tmp_path}/limit.db", _env_file=None)
        )
    ) as client:
        for _ in range(10):
            assert client.post("/api/auth/login", json={"password": "wrong"}).status_code == 401
        assert client.post("/api/auth/login", json={"password": "wrong"}).status_code == 429


def test_optional_cost_environment_normalization(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_INPUT_COST_PER_MILLION", "")
    monkeypatch.setenv("OPENAI_OUTPUT_COST_PER_MILLION", "  ")
    settings = Settings(_env_file=None)
    assert settings.openai_input_cost_per_million is None
    assert settings.openai_output_cost_per_million is None
    monkeypatch.setenv("OPENAI_INPUT_COST_PER_MILLION", "0.40")
    monkeypatch.setenv("OPENAI_OUTPUT_COST_PER_MILLION", "1.60")
    configured = Settings(_env_file=None)
    assert configured.openai_input_cost_per_million == 0.40
    assert configured.openai_output_cost_per_million == 1.60

import json
import stat
import time
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.connections import GOOGLE_SCOPE, Connections
from app.main import create_app


@pytest.fixture
def owner(tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/owner.db",
        demo_mode=False,
        owner_password="only-for-local-test",
        seed_demo_data=False,
        provider_credentials_path=str(tmp_path / "providers.json"),
        _env_file=None,
    )
    with TestClient(create_app(settings)) as client:
        assert (
            client.post("/api/auth/login", json={"password": "only-for-local-test"}).status_code
            == 200
        )
        yield client


def configure_google(client: TestClient) -> None:
    response = client.post(
        "/api/integrations/google/configure",
        json={
            "client_id": "test-client.apps.googleusercontent.com",
            "client_secret": "fixture-only-secret",
        },
    )
    assert response.status_code == 200, response.text


def test_setup_requires_owner_and_never_returns_credentials(owner: TestClient) -> None:
    configure_google(owner)
    assert "fixture-only-secret" not in owner.get("/api/integrations/setup").text
    assert "fixture-only-secret" not in owner.get("/api/integrations").text
    owner.post("/api/auth/logout")
    assert owner.get("/api/integrations/setup").status_code == 401
    assert owner.post("/api/integrations/google/authorize").status_code == 401


def test_demo_cannot_configure_credentials(client: TestClient) -> None:
    assert not client.get("/api/integrations/setup").json()["editable"]
    assert (
        client.post(
            "/api/integrations/google/configure",
            json={
                "client_id": "test-client.apps.googleusercontent.com",
                "client_secret": "fixture-only-secret",
            },
        ).status_code
        == 403
    )


def test_oauth_state_pkce_refresh_and_restart(owner: TestClient) -> None:
    configure_google(owner)
    url = owner.post("/api/integrations/google/authorize").json()["url"]
    query = parse_qs(urlparse(url).query)
    assert query["scope"] == [GOOGLE_SCOPE]
    assert query["access_type"] == ["offline"]
    assert query["code_challenge_method"] == ["S256"]
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.url.host == "oauth2.googleapis.com"
        fields = parse_qs(request.content.decode())
        if fields["grant_type"] == ["authorization_code"]:
            assert fields["code_verifier"]
            return httpx.Response(
                200,
                json={
                    "access_token": "fixture-access",
                    "refresh_token": "fixture-refresh",
                    "expires_in": 3600,
                    "scope": GOOGLE_SCOPE,
                },
            )
        assert fields["refresh_token"] == ["fixture-refresh"]
        return httpx.Response(200, json={"access_token": "renewed-access", "expires_in": 3600})

    owner.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    params = {"state": query["state"][0], "code": "fixture-code"}
    response = owner.get("/api/integrations/google/callback", params=params, follow_redirects=False)
    assert "google=connected#settings" in response.headers["location"]
    assert response.headers["referrer-policy"] == "no-referrer"
    connection = owner.app.state.providers.connections
    path = connection.path
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    fresh = Connections(owner.app.state.settings)
    assert fresh.saved["google_refresh_token"] == "fixture-refresh"
    assert (
        owner.get("/api/integrations/google/callback", params=params, follow_redirects=False)
        .headers["location"]
        .endswith("google=failed#settings")
    )
    assert len(calls) == 1
    connection.saved["google_expires_at"] = time.time() - 10

    async def renew() -> str:
        return await connection.google_token(owner.app.state.providers.http)

    assert owner.portal.call(renew) == "renewed-access"
    assert len(calls) == 2
    assert json.loads(path.read_text())["google_access_token"] == "renewed-access"


def test_oauth_rejects_wrong_session_expiry_and_missing_permission(owner: TestClient) -> None:
    configure_google(owner)

    def authorize() -> str:
        return parse_qs(
            urlparse(owner.post("/api/integrations/google/authorize").json()["url"]).query
        )["state"][0]

    state = authorize()
    owner.post("/api/auth/logout")
    owner.post("/api/auth/login", json={"password": "only-for-local-test"})
    assert (
        owner.get(
            "/api/integrations/google/callback",
            params={"state": state, "code": "unused"},
            follow_redirects=False,
        )
        .headers["location"]
        .endswith("failed#settings")
    )
    state = authorize()
    owner.app.state.providers.connections.pending[state]["expires"] = 0
    assert (
        owner.get(
            "/api/integrations/google/callback",
            params={"state": state, "code": "unused"},
            follow_redirects=False,
        )
        .headers["location"]
        .endswith("failed#settings")
    )
    state = authorize()
    owner.app.state.providers.http = httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(
                200, json={"access_token": "no-scope", "refresh_token": "fixture-refresh"}
            )
        )
    )
    assert (
        owner.get(
            "/api/integrations/google/callback",
            params={"state": state, "code": "unused"},
            follow_redirects=False,
        )
        .headers["location"]
        .endswith("failed#settings")
    )
    assert not owner.app.state.settings.google_access_token


def test_notion_verifies_before_persist_and_disconnect_preserves_records(owner: TestClient) -> None:
    provider = owner.app.state.providers
    provider.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(401, json={"message": "bad"}))
    )
    body = {"token": "fixture-notion-secret"}
    assert owner.post("/api/integrations/notion/configure", json=body).status_code == 422
    assert not provider.connections.path.exists()
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.headers["authorization"] == "Bearer fixture-notion-secret"
        return httpx.Response(200, json={"object": "user", "results": []})

    provider.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    assert owner.post("/api/integrations/notion/configure", json=body).status_code == 200
    assert len(requests) == 2
    assert provider.settings.notion_token == body["token"]
    owner.post("/api/tasks", json={"title": "Keep my task"})
    assert owner.delete("/api/integrations/notion/connection").status_code == 200
    assert not provider.settings.notion_token
    assert any(t["title"] == "Keep my task" for t in owner.get("/api/state").json()["tasks"])
    assert Connections(provider.settings).saved["notion_token"] == ""


def test_cross_origin_cannot_replace_connection(owner: TestClient) -> None:
    assert (
        owner.post(
            "/api/integrations/notion/configure",
            json={"token": "fixture-notion-secret"},
            headers={"Origin": "https://untrusted.example"},
        ).status_code
        == 403
    )


def test_invalid_credentials_are_not_echoed(owner: TestClient) -> None:
    secret = "private-marker-" + "x" * 1100
    response = owner.post("/api/integrations/notion/configure", json={"token": secret})
    assert response.status_code == 422
    assert "private-marker" not in response.text
    response = owner.post(
        "/api/integrations/google/configure",
        json={"client_id": "test-client.apps.googleusercontent.com", "client_secret": secret},
    )
    assert response.status_code == 422
    assert "private-marker" not in response.text


def test_late_google_callback_cannot_reconnect_after_disconnect(owner: TestClient) -> None:
    configure_google(owner)
    connections = owner.app.state.providers.connections
    state = parse_qs(
        urlparse(owner.post("/api/integrations/google/authorize").json()["url"]).query
    )["state"][0]

    def handler(request: httpx.Request) -> httpx.Response:
        connections.disconnect("google")
        return httpx.Response(
            200,
            json={
                "access_token": "late-access",
                "refresh_token": "late-refresh",
                "expires_in": 3600,
                "scope": GOOGLE_SCOPE,
            },
        )

    owner.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    response = owner.get(
        "/api/integrations/google/callback",
        params={"state": state, "code": "fixture-code"},
        follow_redirects=False,
    )
    assert response.headers["location"].endswith("failed#settings")
    assert not connections.saved["google_refresh_token"]
    assert not owner.app.state.settings.google_access_token


def test_login_cookie_allows_oauth_top_level_return(owner: TestClient) -> None:
    response = owner.post("/api/auth/login", json={"password": "only-for-local-test"})
    cookie = response.headers["set-cookie"].lower()
    assert "samesite=lax" in cookie and "httponly" in cookie


def test_calendar_sync_removes_deleted_events_and_keeps_local_records(client: TestClient) -> None:
    from datetime import UTC, datetime, timedelta

    client.app.state.settings.google_access_token = "fixture-access"
    start = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    end = (datetime.now(UTC) + timedelta(days=1, hours=1)).isoformat()
    client.post("/api/events", json={"title": "Local event", "start": start, "end": end})
    client.app.state.providers.http = httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(
                200,
                json={
                    "items": [
                        {
                            "id": "remote-event",
                            "summary": "Remote event",
                            "start": {"dateTime": start},
                            "end": {"dateTime": end},
                        }
                    ]
                },
            )
        )
    )
    assert client.post("/api/integrations/google/sync").status_code == 200
    assert any(e["id"] == "google-remote-event" for e in client.get("/api/state").json()["events"])
    client.app.state.providers.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"items": []}))
    )
    assert client.post("/api/integrations/google/sync").status_code == 200
    events = client.get("/api/state").json()["events"]
    assert not any(e["id"] == "google-remote-event" for e in events)
    assert any(e["title"] == "Local event" for e in events)


def test_notion_task_database_does_not_exclude_other_shared_pages(client: TestClient) -> None:
    client.app.state.settings.notion_token = "fixture-notion-secret"
    client.app.state.settings.notion_database_id = "a" * 32

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/search"):
            return httpx.Response(
                200,
                json={
                    "results": [
                        {
                            "id": "task-page",
                            "parent": {"database_id": "a" * 32},
                            "properties": {
                                "title": {"type": "title", "title": [{"plain_text": "Shared task"}]}
                            },
                        },
                        {
                            "id": "other-page",
                            "parent": {"page_id": "elsewhere"},
                            "properties": {
                                "title": {
                                    "type": "title",
                                    "title": [{"plain_text": "Shared knowledge"}],
                                }
                            },
                        },
                    ]
                },
            )
        return httpx.Response(200, json={"results": []})

    client.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    result = client.post("/api/integrations/notion/sync")
    assert result.status_code == 200
    assert result.json()["imported"] == 2
    assert result.json()["tasks_imported"] == 1
    tasks = client.get("/api/state").json()["tasks"]
    assert any(t["title"] == "Shared task" for t in tasks)
    assert not any(t["title"] == "Shared knowledge" for t in tasks)
    result = client.post("/api/assistant/chat", json={"message": "find Shared knowledge"})
    assert "Shared knowledge" in result.json()["message"]

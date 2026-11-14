import asyncio
import base64
import hashlib
import json
import stat
import time
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import Settings
from app.connections import Connections
from app.main import create_app
from app.spotify import SCOPE, Spotify, SpotifyConfiguration

CLIENT_ID = "a" * 32
TRACK_ID = "4uLU6hMCjMI75M1A2tKUQC"
TOKEN = {
    "access_token": "fixture-spotify-access",
    "refresh_token": "fixture-spotify-refresh",
    "scope": SCOPE,
    "expires_in": 3600,
}
ITEM = {
    "played_at": "2026-11-14T10:00:00Z",
    "track": {
        "id": TRACK_ID,
        "name": "A quiet song",
        "artists": [{"name": "A test artist"}],
        "album": {"name": "Test album", "images": [{"url": "https://i.scdn.co/image/test-cover"}]},
        "explicit": False,
        "external_urls": {"spotify": "https://untrusted.example"},
    },
}


@pytest.fixture
def owner(tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/spotify.db",
        demo_mode=False,
        owner_password="local-fixture-password",
        provider_credentials_path=str(tmp_path / "providers.json"),
        _env_file=None,
    )
    with TestClient(create_app(settings)) as client:
        assert (
            client.post("/api/auth/login", json={"password": "local-fixture-password"}).status_code
            == 200
        )
        yield client


def configure(client: TestClient) -> None:
    assert (
        client.post(
            "/api/integrations/spotify/configure", json={"client_id": CLIENT_ID}
        ).status_code
        == 200
    )


def authorize(client: TestClient) -> dict[str, list[str]]:
    response = client.post("/api/integrations/spotify/authorize")
    assert response.status_code == 200
    return parse_qs(urlparse(response.json()["url"]).query)


def connect(client: TestClient) -> None:
    configure(client)
    query = authorize(client)
    response = client.get(
        "/api/integrations/spotify/callback",
        params={"state": query["state"][0], "code": "fixture-code"},
        follow_redirects=False,
    )
    assert response.status_code == 303
    assert "spotify=connected" in response.headers["location"]


def set_http(client: TestClient, handler):  # type: ignore[no-untyped-def]
    client.portal.call(client.app.state.providers.http.aclose)
    client.app.state.providers.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_setup_auth_and_demo(owner: TestClient, client: TestClient) -> None:
    assert (
        client.post(
            "/api/integrations/spotify/configure", json={"client_id": CLIENT_ID}
        ).status_code
        == 403
    )
    assert (
        owner.post("/api/integrations/spotify/configure", json={"client_id": "invalid"}).status_code
        == 422
    )
    assert (
        owner.post(
            "/api/integrations/spotify/configure",
            json={"client_id": CLIENT_ID},
            headers={"Origin": "https://evil.example"},
        ).status_code
        == 403
    )
    assert owner.get("/api/integrations/spotify/recent").json() == {
        "status": "not_connected",
        "configured": False,
        "track": None,
    }
    configure(owner)
    assert owner.get("/api/integrations/setup").json()["spotify_client_configured"]
    owner.post("/api/auth/logout")
    for path in ("/api/integrations/spotify/recent", "/api/integrations/spotify/callback"):
        assert owner.get(path).status_code == 401
    assert owner.post("/api/integrations/spotify/authorize").status_code == 401


def test_pkce_last_track_cache_and_secret_storage(owner: TestClient) -> None:
    configure(owner)
    before = owner.get("/api/state").json()
    query = authorize(owner)
    assert query["scope"] == [SCOPE]
    assert query["code_challenge_method"] == ["S256"]
    assert query["redirect_uri"] == ["http://127.0.0.1:5173/api/integrations/spotify/callback"]
    recent_calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "accounts.spotify.com":
            fields = parse_qs(request.content.decode())
            assert "client_secret" not in fields
            verifier = fields["code_verifier"][0]
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
                .rstrip(b"=")
                .decode()
            )
            assert query["code_challenge"] == [challenge]
            return httpx.Response(200, json=TOKEN)
        assert request.url.host == "api.spotify.com"
        assert request.url.params["limit"] == "1"
        recent_calls.append(request)
        return httpx.Response(200, json={"items": [ITEM]})

    set_http(owner, handler)
    callback = {"state": query["state"][0], "code": "fixture-code"}
    response = owner.get(
        "/api/integrations/spotify/callback", params=callback, follow_redirects=False
    )
    assert "spotify=connected" in response.headers["location"]
    first = owner.get("/api/integrations/spotify/recent").json()
    assert first["track"]["name"] == "A quiet song"
    assert first["track"]["url"] == f"https://open.spotify.com/track/{TRACK_ID}"
    assert first["track"]["uri"] == f"spotify:track:{TRACK_ID}"
    assert owner.get("/api/integrations/spotify/recent").json() == first
    assert len(recent_calls) == 1
    assert (
        "spotify=failed"
        in owner.get(
            "/api/integrations/spotify/callback", params=callback, follow_redirects=False
        ).headers["location"]
    )
    assert owner.get("/api/state").json() == before
    for path in (
        "/api/state",
        "/api/integrations",
        "/api/integrations/setup",
        "/api/integrations/spotify/recent",
    ):
        output = owner.get(path).text
        assert TOKEN["access_token"] not in output
        assert TOKEN["refresh_token"] not in output
    path = Path(owner.app.state.settings.provider_credentials_path)
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert json.loads(path.read_text())["spotify_refresh_token"] == TOKEN["refresh_token"]


def test_refresh_rotation_and_disconnect(owner: TestClient) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "accounts.spotify.com":
            fields = parse_qs(request.content.decode())
            return httpx.Response(
                200,
                json=TOKEN
                if fields["grant_type"] == ["authorization_code"]
                else {
                    **TOKEN,
                    "access_token": "rotated-access",
                    "refresh_token": "rotated-refresh",
                },
            )
        assert request.headers["authorization"] == "Bearer rotated-access"
        return httpx.Response(200, json={"items": []})

    set_http(owner, handler)
    connect(owner)
    store = owner.app.state.providers.connections
    store.persist({"spotify_expires_at": 0})
    assert owner.get("/api/integrations/spotify/recent").json()["status"] == "empty"
    assert store.saved["spotify_refresh_token"] == "rotated-refresh"
    assert owner.delete("/api/integrations/spotify/connection").status_code == 200
    assert owner.get("/api/integrations/spotify/recent").json()["status"] == "not_connected"
    assert store.saved["spotify_refresh_token"] == ""
    assert owner.app.state.providers.spotify.cached is None


def test_wrong_session_cancel_expiry_and_reconfigure_invalidate_attempts(owner: TestClient) -> None:
    configure(owner)
    query = authorize(owner)
    owner.post("/api/auth/login", json={"password": "local-fixture-password"})
    result = owner.get(
        "/api/integrations/spotify/callback",
        params={"state": query["state"][0], "code": "fixture"},
        follow_redirects=False,
    )
    assert "spotify=failed" in result.headers["location"]
    query = authorize(owner)
    result = owner.get(
        "/api/integrations/spotify/callback",
        params={"state": query["state"][0], "error": "access_denied"},
        follow_redirects=False,
    )
    assert "spotify=failed" in result.headers["location"]
    assert query["state"][0] not in owner.app.state.providers.spotify.pending
    query = authorize(owner)
    owner.app.state.providers.spotify.pending[query["state"][0]]["expires"] = time.time() - 1
    assert (
        "spotify=failed"
        in owner.get(
            "/api/integrations/spotify/callback",
            params={"state": query["state"][0], "code": "fixture"},
            follow_redirects=False,
        ).headers["location"]
    )
    authorize(owner)
    configure(owner)
    assert not owner.app.state.providers.spotify.pending


@pytest.mark.parametrize("refresh", ["", None, 123, "x" * 8193])
def test_malformed_refresh_never_persists_partial_tokens(
    owner: TestClient, refresh: object
) -> None:
    spotify = owner.app.state.providers.spotify
    before = dict(spotify.store.saved)
    for initial in (True, False):
        with pytest.raises(HTTPException):
            spotify.save_token({**TOKEN, "refresh_token": refresh}, initial=initial)
        assert spotify.store.saved == before


def test_rate_limit_cache_and_unsafe_artwork(owner: TestClient) -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "accounts.spotify.com":
            return httpx.Response(200, json=TOKEN)
        calls.append(request)
        return httpx.Response(429, headers={"Retry-After": "120"})

    set_http(owner, handler)
    connect(owner)
    assert owner.get("/api/integrations/spotify/recent").json()["retry_after"] == 120
    assert owner.get("/api/integrations/spotify/recent").json()["status"] == "rate_limited"
    assert len(calls) == 1
    from app.spotify import parse_track

    item = {
        **ITEM,
        "track": {
            **ITEM["track"],
            "album": {"name": "Test", "images": [{"url": "https://evil.example/cover"}]},
        },
    }
    assert parse_track(item)["image_url"] is None
    assert parse_track({"track": {"id": "javascript:alert(1)"}}) is None


def test_disconnect_waits_for_refresh_and_cannot_be_undone(tmp_path: Path) -> None:
    async def scenario() -> None:
        store = Connections(
            Settings(provider_credentials_path=str(tmp_path / "providers.json"), _env_file=None)
        )
        spotify = Spotify(store)
        await spotify.configure(SpotifyConfiguration(client_id=CLIENT_ID))
        spotify.save_token(TOKEN, initial=True)
        store.persist({"spotify_expires_at": 0})
        started, finish = asyncio.Event(), asyncio.Event()

        async def handler(request: httpx.Request) -> httpx.Response:
            if request.url.host == "accounts.spotify.com":
                started.set()
                await finish.wait()
                return httpx.Response(200, json=TOKEN)
            return httpx.Response(200, json={"items": [ITEM]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            read = asyncio.create_task(spotify.recent(http))
            await started.wait()
            disconnect = asyncio.create_task(spotify.disconnect())
            await asyncio.sleep(0)
            assert not disconnect.done()
            finish.set()
            await read
            await disconnect
            assert not spotify.connected and spotify.cached is None
            assert (await spotify.recent(http))["status"] == "not_connected"

    asyncio.run(scenario())


def test_revoked_refresh_and_token_rate_limit_are_honest(owner: TestClient) -> None:
    response_status = 200
    token_calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        token_calls.append(request)
        if response_status == 200:
            return httpx.Response(200, json=TOKEN)
        return httpx.Response(
            response_status, headers={"Retry-After": "90"}, json={"error": "fixture-private-error"}
        )

    set_http(owner, handler)
    connect(owner)
    spotify = owner.app.state.providers.spotify
    spotify.store.persist({"spotify_expires_at": 0})
    response_status = 429
    assert owner.get("/api/integrations/spotify/recent").json()["retry_after"] == 90
    count = len(token_calls)
    owner.get("/api/integrations/spotify/recent")
    assert len(token_calls) == count
    spotify.cached = None
    response_status = 400
    response = owner.get("/api/integrations/spotify/recent")
    assert response.status_code == 409
    assert "fixture-private-error" not in response.text
    assert not spotify.connected
    assert owner.get("/api/integrations/spotify/recent").json()["status"] == "not_connected"


def test_refresh_without_replacement_preserves_previous_token_and_restart(
    owner: TestClient,
) -> None:
    spotify = owner.app.state.providers.spotify
    configure(owner)
    spotify.save_token(TOKEN, initial=True)
    spotify.save_token({"access_token": "fresh-access", "expires_in": 3600}, initial=False)
    assert spotify.store.saved["spotify_refresh_token"] == TOKEN["refresh_token"]
    restored = Spotify(Connections(owner.app.state.settings))
    assert restored.connected and restored.configured
    assert restored.store.saved["spotify_access_token"] == "fresh-access"

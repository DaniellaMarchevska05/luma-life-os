"""Owner-only Spotify listening history. Tokens stay in the private provider store."""

import asyncio
import base64
import hashlib
import re
import secrets
import time
from typing import Any
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import HTTPException
from pydantic import Field

from app.connections import Connections
from app.models import StrictModel

SCOPE = "user-read-recently-played"


class SpotifyConfiguration(StrictModel):
    client_id: str = Field(pattern=r"^[a-fA-F0-9]{32}$")


class Spotify:
    def __init__(self, store: Connections):
        self.store = store
        self.lock = asyncio.Lock()
        self.pending: dict[str, dict[str, Any]] = {}
        self.cached: tuple[float, dict[str, Any]] | None = None

    @property
    def configured(self) -> bool:
        return bool(self.store.saved.get("spotify_client_id"))

    @property
    def connected(self) -> bool:
        return bool(self.store.saved.get("spotify_refresh_token"))

    @property
    def redirect_uri(self) -> str:
        return self.store.settings.app_public_url + "/api/integrations/spotify/callback"

    def setup(self) -> dict[str, Any]:
        return {
            "spotify_client_configured": self.configured,
            "spotify_redirect_uri": self.redirect_uri,
        }

    def clear(self) -> None:
        self.cached = None
        self.pending.clear()

    async def configure(self, body: SpotifyConfiguration) -> None:
        if urlsplit(self.redirect_uri).hostname == "localhost":
            raise HTTPException(
                422,
                "Spotify needs an HTTPS address or 127.0.0.1, not localhost. Update APP_PUBLIC_URL first.",
            )
        async with self.lock:
            changes: dict[str, Any] = {"spotify_client_id": body.client_id}
            if self.store.saved.get("spotify_client_id") != body.client_id:
                changes.update(
                    spotify_access_token="", spotify_refresh_token="", spotify_expires_at=0
                )
            self.store.persist(changes)
            self.clear()

    async def disconnect(self) -> None:
        async with self.lock:
            self.store.persist(
                {"spotify_access_token": "", "spotify_refresh_token": "", "spotify_expires_at": 0}
            )
            self.clear()

    async def authorize(self, session: str) -> str:
        async with self.lock:
            if not self.configured:
                raise HTTPException(409, "Spotify app setup is needed before connecting.")
            self.pending = {
                key: value for key, value in self.pending.items() if value["expires"] > time.time()
            }
            if len(self.pending) >= 10:
                raise HTTPException(429, "Too many connection attempts. Try again in ten minutes.")
            state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
            self.pending[state] = {
                "session": hashlib.sha256(session.encode()).hexdigest(),
                "verifier": verifier,
                "expires": time.time() + 600,
            }
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
                .rstrip(b"=")
                .decode()
            )
            return "https://accounts.spotify.com/authorize?" + urlencode(
                {
                    "client_id": self.store.saved["spotify_client_id"],
                    "response_type": "code",
                    "redirect_uri": self.redirect_uri,
                    "scope": SCOPE,
                    "state": state,
                    "code_challenge_method": "S256",
                    "code_challenge": challenge,
                }
            )

    def save_token(self, body: dict[str, Any], *, initial: bool) -> None:
        access, refresh = body.get("access_token"), body.get("refresh_token")
        if not isinstance(access, str) or not access or len(access) > 8192:
            raise HTTPException(502, "Spotify did not return usable access. Please reconnect.")
        if (initial or "scope" in body) and SCOPE not in str(body.get("scope", "")).split():
            raise HTTPException(409, "Allow recently played access when connecting Spotify.")
        if (initial or "refresh_token" in body) and (
            not isinstance(refresh, str) or not refresh or len(refresh) > 8192
        ):
            raise HTTPException(502, "Spotify did not allow access renewal. Please reconnect.")
        expiry = body.get("expires_in", 3600)
        if not isinstance(expiry, (int, float)) or not 0 < expiry <= 86400:
            raise HTTPException(502, "Spotify returned invalid access. Please reconnect.")
        changes: dict[str, Any] = {
            "spotify_access_token": access,
            "spotify_expires_at": time.time() + expiry,
        }
        if isinstance(refresh, str) and refresh and len(refresh) <= 8192:
            changes["spotify_refresh_token"] = refresh
        self.store.persist(changes)

    async def callback(
        self, http: httpx.AsyncClient, state: str, code: str, session: str, error: str
    ) -> None:
        async with self.lock:
            pending = self.pending.get(state)
            if (
                not pending
                or pending["expires"] <= time.time()
                or not secrets.compare_digest(
                    pending["session"], hashlib.sha256(session.encode()).hexdigest()
                )
            ):
                raise HTTPException(
                    400, "This Spotify connection attempt expired. Start again from Settings."
                )
            del self.pending[state]
            if error or not code:
                raise HTTPException(400, "Spotify access was not granted.")
            response = await http.post(
                "https://accounts.spotify.com/api/token",
                data={
                    "grant_type": "authorization_code",
                    "client_id": self.store.saved["spotify_client_id"],
                    "redirect_uri": self.redirect_uri,
                    "code": code,
                    "code_verifier": pending["verifier"],
                },
            )
            if not response.is_success:
                raise HTTPException(
                    400, "Spotify could not connect. Check the app setup and try again."
                )
            self.save_token(response.json(), initial=True)
            self.clear()

    async def token(self, http: httpx.AsyncClient) -> str:
        # Caller holds the lock, so concurrent reads cannot rotate the same token twice.
        if self.store.saved.get("spotify_expires_at", 0) > time.time() + 60:
            return str(self.store.saved["spotify_access_token"])
        response = await http.post(
            "https://accounts.spotify.com/api/token",
            data={
                "grant_type": "refresh_token",
                "client_id": self.store.saved["spotify_client_id"],
                "refresh_token": self.store.saved["spotify_refresh_token"],
            },
        )
        if response.status_code in (400, 401):
            self.store.persist(
                {"spotify_access_token": "", "spotify_refresh_token": "", "spotify_expires_at": 0}
            )
            self.clear()
            raise HTTPException(409, "Spotify access expired. Reconnect in Settings.")
        if response.status_code == 429:
            raw = response.headers.get("Retry-After", "60")
            seconds = min(3600, max(30, int(raw))) if raw.isdigit() else 60
            raise HTTPException(
                429, "Spotify needs a moment.", headers={"Retry-After": str(seconds)}
            )
        response.raise_for_status()
        self.save_token(response.json(), initial=False)
        return str(self.store.saved["spotify_access_token"])

    async def recent(self, http: httpx.AsyncClient) -> dict[str, Any]:
        async with self.lock:
            if not self.connected:
                return {"status": "not_connected", "configured": self.configured, "track": None}
            if self.cached and self.cached[0] > time.monotonic():
                return self.cached[1]
            try:
                token = await self.token(http)
                response = await http.get(
                    "https://api.spotify.com/v1/me/player/recently-played",
                    params={"limit": 1},
                    headers={"Authorization": "Bearer " + token},
                )
                if response.status_code == 401:
                    self.store.persist({"spotify_expires_at": 0})
                    token = await self.token(http)
                    response = await http.get(
                        "https://api.spotify.com/v1/me/player/recently-played",
                        params={"limit": 1},
                        headers={"Authorization": "Bearer " + token},
                    )
                if response.status_code == 429:
                    raw = response.headers.get("Retry-After", "60")
                    seconds = min(3600, max(30, int(raw))) if raw.isdigit() else 60
                    result: dict[str, Any] = {
                        "status": "rate_limited",
                        "track": None,
                        "retry_after": seconds,
                    }
                    self.cached = (time.monotonic() + seconds, result)
                    return result
                if response.status_code in (401, 403):
                    raise HTTPException(
                        409,
                        "Spotify could not share listening history. Reconnect, or check that your account is allowed in the Spotify app setup.",
                    )
                response.raise_for_status()
                items = response.json().get("items", [])
                track = parse_track(items[0]) if items else None
                result = {"status": "connected" if track else "empty", "track": track}
                self.cached = (time.monotonic() + 30, result)
                return result
            except HTTPException as exc:
                if exc.status_code == 429:
                    seconds = int((exc.headers or {}).get("Retry-After", "60"))
                    limited: dict[str, Any] = {
                        "status": "rate_limited",
                        "track": None,
                        "retry_after": seconds,
                    }
                    self.cached = (time.monotonic() + seconds, limited)
                    return limited
                raise
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
                raise HTTPException(
                    502, "Spotify is unavailable right now. Please try again shortly."
                ) from None


def parse_track(item: dict[str, Any]) -> dict[str, Any] | None:
    track = item.get("track") or {}
    ident = track.get("id")
    if (
        track.get("is_local")
        or not isinstance(ident, str)
        or not re.fullmatch(r"[A-Za-z0-9]{22}", ident)
    ):
        return None
    name = track.get("name")
    if not isinstance(name, str) or not name:
        return None
    album = track.get("album") or {}
    image = None
    for candidate in reversed(album.get("images", [])):
        url = candidate.get("url")
        if isinstance(url, str):
            parsed = urlsplit(url)
            if (
                parsed.scheme == "https"
                and parsed.netloc == "i.scdn.co"
                and parsed.path.startswith("/image/")
            ):
                image = url
                break
    artists = [a["name"] for a in track.get("artists", []) if isinstance(a.get("name"), str)]
    return {
        "id": ident,
        "name": name,
        "artists": artists,
        "album": album.get("name", "") if isinstance(album.get("name", ""), str) else "",
        "image_url": image,
        "url": f"https://open.spotify.com/track/{ident}",
        "uri": f"spotify:track:{ident}",
        "played_at": item.get("played_at"),
        "explicit": bool(track.get("explicit")),
    }

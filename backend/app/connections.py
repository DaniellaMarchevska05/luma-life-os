"""Single-owner provider credentials and read-only Google authorization."""

import base64
import hashlib
import json
import os
import secrets
import tempfile
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException
from pydantic import Field, SecretStr

from app.config import Settings
from app.models import StrictModel

GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly"
NOTION_VERSION = "2022-06-28"


class GoogleConfiguration(StrictModel):
    client_id: str = Field(
        min_length=10, max_length=500, pattern=r"^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$"
    )
    client_secret: SecretStr = Field(min_length=1, max_length=1000)
    calendar_id: str = Field(default="primary", min_length=1, max_length=500)


class NotionConfiguration(StrictModel):
    token: SecretStr = Field(min_length=10, max_length=1000)
    database_id: str = Field(default="", pattern=r"^([a-fA-F0-9]{32}|[a-fA-F0-9-]{36})?$")


class Connections:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.path = Path(settings.provider_credentials_path)
        self.saved: dict[str, Any] = {}
        self.pending: dict[str, dict[str, Any]] = {}
        self.google_generation = 0
        if self.path.exists():
            self.saved = json.loads(self.path.read_text())
            if not isinstance(self.saved, dict):
                raise ValueError("Invalid provider credential store")
        self.apply()

    def apply(self) -> None:
        for field in (
            "google_access_token",
            "google_calendar_id",
            "notion_token",
            "notion_database_id",
        ):
            if field in self.saved:
                setattr(self.settings, field, self.saved[field])

    def persist(self, changes: dict[str, Any]) -> None:
        data = {**self.saved, **changes}
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(dir=self.path.parent, prefix=".providers-")
        try:
            with os.fdopen(fd, "w") as stream:
                os.fchmod(stream.fileno(), 0o600)
                json.dump(data, stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.path)
        except OSError:
            Path(temporary).unlink(missing_ok=True)
            raise HTTPException(
                503, "Could not save the connection securely. Please retry."
            ) from None
        self.saved = data
        self.apply()

    @property
    def redirect_uri(self) -> str:
        return self.settings.app_public_url.rstrip("/") + "/api/integrations/google/callback"

    def setup(self) -> dict[str, Any]:
        return {
            "editable": not self.settings.demo_mode,
            "google_client_configured": bool(self.saved.get("google_client_id")),
            "google_redirect_uri": self.redirect_uri,
            "google_calendar_id": self.settings.google_calendar_id,
            "notion_database_id": self.settings.notion_database_id,
        }

    def configure_google(self, body: GoogleConfiguration) -> None:
        changes: dict[str, Any] = {
            "google_client_id": body.client_id,
            "google_client_secret": body.client_secret.get_secret_value(),
            "google_calendar_id": body.calendar_id,
        }
        if self.saved.get("google_client_id") != body.client_id:
            changes.update(google_access_token="", google_refresh_token="", google_expires_at=0)
        self.persist(changes)
        self.pending.clear()
        self.google_generation += 1

    def authorize(self, session: str) -> str:
        if not self.saved.get("google_client_id"):
            raise HTTPException(409, "Set up the Google OAuth client first.")
        state = secrets.token_urlsafe(32)
        verifier = secrets.token_urlsafe(64)
        self.pending = {
            key: value for key, value in self.pending.items() if value["expires"] > time.time()
        }
        if len(self.pending) >= 10:
            raise HTTPException(429, "Too many connection attempts. Try again in ten minutes.")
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
        return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(
            {
                "client_id": self.saved["google_client_id"],
                "redirect_uri": self.redirect_uri,
                "response_type": "code",
                "scope": GOOGLE_SCOPE,
                "access_type": "offline",
                "prompt": "consent",
                "state": state,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            }
        )

    async def callback(
        self, http: httpx.AsyncClient, state: str, code: str, session: str, error: str
    ) -> None:
        pending = self.pending.get(state)
        if (
            not pending
            or pending["expires"] <= time.time()
            or not secrets.compare_digest(
                pending["session"], hashlib.sha256(session.encode()).hexdigest()
            )
        ):
            raise HTTPException(400, "This connection attempt expired. Start again from Settings.")
        del self.pending[state]
        generation = self.google_generation
        if error or not code:
            raise HTTPException(400, "Google access was not granted. No connection was changed.")
        response = await http.post(
            "https://oauth2.googleapis.com/token",
            data={
                "grant_type": "authorization_code",
                "client_id": self.saved["google_client_id"],
                "client_secret": self.saved["google_client_secret"],
                "redirect_uri": self.redirect_uri,
                "code": code,
                "code_verifier": pending["verifier"],
            },
        )
        if not response.is_success:
            raise HTTPException(
                400,
                "Google could not complete the connection. Check the OAuth setup and try again.",
            )
        if generation != self.google_generation:
            raise HTTPException(409, "The Google connection changed. Start again from Settings.")
        token = response.json()
        if (
            GOOGLE_SCOPE not in token.get("scope", "").split()
            or not token.get("refresh_token")
            or not token.get("access_token")
        ):
            raise HTTPException(
                400,
                "Google did not grant calendar access with renewal. Reconnect and allow read-only calendar access.",
            )
        self.persist(
            {
                "google_access_token": token["access_token"],
                "google_refresh_token": token["refresh_token"],
                "google_expires_at": time.time() + int(token.get("expires_in", 3600)),
            }
        )
        self.google_generation += 1
        self.pending.clear()

    async def google_token(self, http: httpx.AsyncClient) -> str:
        if not self.saved.get("google_refresh_token"):
            return self.settings.google_access_token
        if self.saved.get("google_expires_at", 0) > time.time() + 60:
            return str(self.saved["google_access_token"])
        generation = self.google_generation
        response = await http.post(
            "https://oauth2.googleapis.com/token",
            data={
                "grant_type": "refresh_token",
                "client_id": self.saved["google_client_id"],
                "client_secret": self.saved["google_client_secret"],
                "refresh_token": self.saved["google_refresh_token"],
            },
        )
        if response.status_code in (400, 401):
            raise HTTPException(
                409, "Google access has expired or was revoked. Reconnect in Settings."
            )
        response.raise_for_status()
        if generation != self.google_generation:
            raise HTTPException(409, "The Google connection changed. Sync again from Settings.")
        token = response.json()
        if not token.get("access_token"):
            raise HTTPException(502, "Google did not return a usable token. Please reconnect.")
        self.persist(
            {
                "google_access_token": token["access_token"],
                "google_expires_at": time.time() + int(token.get("expires_in", 3600)),
            }
        )
        return str(token["access_token"])

    async def configure_notion(self, http: httpx.AsyncClient, body: NotionConfiguration) -> None:
        headers = {
            "Authorization": "Bearer " + body.token.get_secret_value(),
            "Notion-Version": NOTION_VERSION,
        }
        response = await http.get("https://api.notion.com/v1/users/me", headers=headers)
        if response.status_code in (401, 403):
            raise HTTPException(
                422,
                "Notion rejected this token. Check the internal connection token and its read permissions.",
            )
        response.raise_for_status()
        check = await http.post(
            "https://api.notion.com/v1/search",
            headers=headers,
            json={"page_size": 1, "filter": {"value": "page", "property": "object"}},
        )
        if check.status_code in (401, 403):
            raise HTTPException(
                422, "Allow Read content for the Notion connection, then try again."
            )
        check.raise_for_status()
        if body.database_id:
            check = await http.get(
                "https://api.notion.com/v1/databases/" + body.database_id, headers=headers
            )
            if check.status_code in (403, 404):
                raise HTTPException(
                    422, "Share this database with the Notion connection before saving."
                )
            check.raise_for_status()
        self.persist(
            {"notion_token": body.token.get_secret_value(), "notion_database_id": body.database_id}
        )

    def disconnect(self, provider: str) -> None:
        if provider == "google":
            self.persist(
                {"google_access_token": "", "google_refresh_token": "", "google_expires_at": 0}
            )
            self.pending.clear()
            self.google_generation += 1
        elif provider == "notion":
            self.persist({"notion_token": "", "notion_database_id": ""})
        else:
            raise HTTPException(404, "Unknown connection")

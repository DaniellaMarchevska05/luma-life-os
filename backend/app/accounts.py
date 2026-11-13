"""Single-owner account credentials, separate from workspace records exposed to clients."""

import asyncio
import hashlib
import hmac
import secrets
import time

from fastapi import HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.db import Record, SessionToken

ACCOUNT_ID = "owner-account"


class RegisterAccount(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=15, max_length=128)
    setup_password: str = Field(default="", max_length=1024)

    @field_validator("username", mode="before")
    @classmethod
    def normalize_username(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class ChangePassword(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=15, max_length=128)


def _derive(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=192 * 1024 * 1024, dklen=32
    )


async def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    value = await asyncio.to_thread(_derive, password, salt)
    return f"scrypt-v1:{salt.hex()}:{value.hex()}"


async def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, salt, expected = encoded.split(":")
        if algorithm != "scrypt-v1" or len(salt) != 32 or len(expected) != 64:
            return False
        value = await asyncio.to_thread(_derive, password, bytes.fromhex(salt))
        return hmac.compare_digest(value, bytes.fromhex(expected))
    except (ValueError, TypeError):
        return False


def verify_setup_password(password: str, settings: Settings) -> bool:
    return bool(settings.owner_password) and hmac.compare_digest(
        hashlib.sha256(password.encode()).digest(),
        hashlib.sha256(settings.owner_password.encode()).digest(),
    )


async def attempt_limit(db: AsyncSession) -> Record:
    limiter = await db.get(Record, "login-limiter")
    attempts = [t for t in limiter.data["attempts"] if t > time.time() - 300] if limiter else []
    if len(attempts) >= 10:
        raise HTTPException(429, "Too many login attempts; retry in five minutes")
    if limiter is None:
        limiter = Record(id="login-limiter", collection="internal", data={"attempts": attempts})
        db.add(limiter)
    else:
        limiter.data = {"attempts": attempts}
    return limiter


async def failed_attempt(db: AsyncSession, limiter: Record, status: int = 401) -> None:
    limiter.data = {"attempts": [*limiter.data["attempts"], time.time()]}
    await db.commit()
    raise HTTPException(status, "Invalid credentials")


async def issue_session(
    db: AsyncSession,
    response: Response,
    settings: Settings,
    *,
    revoke_all: bool = False,
    old_token: str | None = None,
) -> None:
    if revoke_all:
        await db.execute(delete(SessionToken))
    elif old_token:
        await db.execute(
            delete(SessionToken).where(
                SessionToken.digest == hashlib.sha256(old_token.encode()).hexdigest()
            )
        )
    current = time.time()
    await db.execute(delete(SessionToken).where(SessionToken.expires_at < current))
    token = secrets.token_urlsafe(48)
    db.add(
        SessionToken(
            digest=hashlib.sha256(token.encode()).hexdigest(),
            expires_at=current + settings.session_ttl_seconds,
        )
    )
    response.set_cookie(
        "luma_session",
        token,
        httponly=True,
        secure=settings.production,
        samesite="lax",
        max_age=settings.session_ttl_seconds,
        path="/api",
    )

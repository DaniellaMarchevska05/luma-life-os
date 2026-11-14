import asyncio
import hashlib
import json
import time
from collections.abc import Callable, Coroutine
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from openai import OpenAIError
from pydantic import ValidationError
from sqlalchemy import delete
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import RedirectResponse

from app.accounts import (
    ACCOUNT_ID,
    ChangePassword,
    RegisterAccount,
    attempt_limit,
    failed_attempt,
    hash_password,
    issue_session,
    verify_password,
    verify_setup_password,
)
from app.connections import GoogleConfiguration, NotionConfiguration
from app.db import (
    Conversation,
    Document,
    Operation,
    Record,
    SessionToken,
    index_record,
    is_sqlite_busy,
    now,
    state,
    uid,
)
from app.integrations import Providers, shopping
from app.models import (
    COLLECTIONS,
    ApproveRequest,
    ChatRequest,
    ChatResponse,
    Checkin,
    Login,
    Profile,
    ShoppingRecommendation,
)
from app.spotify import SpotifyConfiguration


async def authenticated(db: AsyncSession, token: str | None, demo: bool) -> bool:
    if demo:
        return True
    if not token:
        return False
    session = await db.get(SessionToken, hashlib.sha256(token.encode()).hexdigest())
    return session is not None and session.expires_at > time.time()


class TransactionRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def wrapped(request: Request) -> Response:
            settings = request.app.state.settings
            database = request.app.state.database
            mutating = request.method in ("POST", "PATCH", "DELETE", "PUT")
            origin = request.headers.get("origin")
            if mutating and origin and origin not in settings.origins:
                raise HTTPException(403, "Origin not allowed")
            if mutating and request.headers.get("sec-fetch-site") == "cross-site":
                raise HTTPException(403, "Cross-site mutation rejected")
            body = await request.body()
            if len(body) > 100_000:
                raise HTTPException(413, "Request body too large")
            async with database.sessions() as db:
                request.state.db = db
                if mutating:
                    try:
                        await database.lock(db)
                    except OperationalError as exc:
                        if not is_sqlite_busy(exc):
                            raise
                        await db.rollback()
                        raise HTTPException(
                            503,
                            "Luma is finishing another request. No changes were saved; please retry shortly.",
                            headers={"Retry-After": "1"},
                        ) from None
                public = request.url.path in (
                    "/api/health",
                    "/api/auth/status",
                    "/api/auth/login",
                    "/api/auth/logout",
                    "/api/auth/account",
                    "/api/auth/register",
                )
                if not public and not await authenticated(
                    db, request.cookies.get("luma_session"), settings.demo_mode
                ):
                    raise HTTPException(401, "Authentication required")
                key = (
                    request.headers.get("idempotency-key")
                    if mutating and not public and not request.url.path.startswith("/api/auth/")
                    else None
                )
                fingerprint = hashlib.sha256(
                    request.method.encode() + request.url.path.encode() + body
                ).hexdigest()
                if key:
                    if len(key) > 160:
                        raise HTTPException(422, "Idempotency-Key too long")
                    operation = await db.get(Operation, key)
                    if operation:
                        if operation.fingerprint != fingerprint:
                            raise HTTPException(
                                409, "Idempotency-Key already used for a different request"
                            )
                        return (
                            Response(status_code=204)
                            if operation.status == 204
                            else JSONResponse(operation.response, status_code=operation.status)
                        )
                try:
                    response = await handler(request)
                    if response.status_code < 400:
                        if key:
                            db.add(
                                Operation(
                                    key=key,
                                    fingerprint=fingerprint,
                                    response=json.loads(bytes(response.body))
                                    if response.body
                                    else {},
                                    status=response.status_code,
                                )
                            )
                        if mutating:
                            await db.commit()
                    else:
                        await db.rollback()
                    return response
                except ValidationError as exc:
                    await db.rollback()
                    raise HTTPException(
                        422,
                        [
                            {"loc": e["loc"], "msg": e["msg"], "type": e["type"]}
                            for e in exc.errors()
                        ],
                    ) from None
                except (httpx.HTTPError, OpenAIError, TimeoutError):
                    await db.rollback()
                    raise HTTPException(
                        502, "Provider unavailable; no local changes were saved"
                    ) from None

        return wrapped


router = APIRouter(prefix="/api", route_class=TransactionRoute)


@router.get("/health")
async def health(request: Request) -> dict[str, str]:
    from sqlalchemy import text

    await request.state.db.execute(text("SELECT 1"))
    return {"status": "ok", "service": "luma-backend"}


@router.get("/auth/status")
async def auth_status(request: Request) -> dict[str, bool]:
    demo = request.app.state.settings.demo_mode
    return {
        "authenticated": await authenticated(
            request.state.db, request.cookies.get("luma_session"), demo
        ),
        "demo_mode": demo,
    }


@router.post("/auth/login")
async def login(payload: Login, request: Request, response: Response) -> dict[str, bool]:
    s = request.app.state.settings
    db = request.state.db
    limiter = await attempt_limit(db)
    account = await db.get(Record, ACCOUNT_ID)
    if account:
        password_valid = await verify_password(payload.password, account.data["password_hash"])
        valid = password_valid and payload.username.strip().lower() == account.data["username"]
    else:
        valid = verify_setup_password(payload.password, s)
    if not valid:
        await failed_attempt(db, limiter)
    limiter.data = {"attempts": []}
    await issue_session(db, response, s, old_token=request.cookies.get("luma_session"))
    return {"authenticated": True, "demo_mode": s.demo_mode}


@router.get("/auth/account")
async def account_status(request: Request) -> dict[str, Any]:
    db = request.state.db
    account = await db.get(Record, ACCOUNT_ID)
    signed_in = await authenticated(db, request.cookies.get("luma_session"), False)
    return {
        "registered": account is not None,
        "username": account.data["username"] if account and signed_in else None,
        "demo_mode": request.app.state.settings.demo_mode,
    }


@router.post("/auth/register")
async def register_account(
    payload: RegisterAccount, request: Request, response: Response
) -> dict[str, Any]:
    db, settings = request.state.db, request.app.state.settings
    if settings.demo_mode:
        raise HTTPException(409, "Account setup is unavailable in demo mode")
    if await db.get(Record, ACCOUNT_ID):
        raise HTTPException(409, "This workspace already has an account. Sign in instead.")
    limiter = await attempt_limit(db)
    signed_in = await authenticated(db, request.cookies.get("luma_session"), False)
    if not signed_in and not verify_setup_password(payload.setup_password, settings):
        await failed_attempt(db, limiter)
    db.add(
        Record(
            id=ACCOUNT_ID,
            collection="internal",
            data={
                "username": payload.username,
                "password_hash": await hash_password(payload.password),
            },
        )
    )
    limiter.data = {"attempts": []}
    await issue_session(db, response, settings, revoke_all=True)
    return {"registered": True, "username": payload.username, "demo_mode": False}


@router.post("/auth/password")
async def change_password(
    payload: ChangePassword, request: Request, response: Response
) -> dict[str, bool]:
    db, settings = request.state.db, request.app.state.settings
    if settings.demo_mode:
        raise HTTPException(409, "Password changes are unavailable in demo mode")
    account = await db.get(Record, ACCOUNT_ID)
    if account is None:
        raise HTTPException(409, "Create your account first")
    limiter = await attempt_limit(db)
    if not await verify_password(payload.current_password, account.data["password_hash"]):
        await failed_attempt(db, limiter, status=403)
    account.data = {**account.data, "password_hash": await hash_password(payload.password)}
    limiter.data = {"attempts": []}
    await issue_session(db, response, settings, revoke_all=True)
    return {"updated": True}


@router.post("/auth/logout")
async def logout(request: Request, response: Response) -> dict[str, bool]:
    token = request.cookies.get("luma_session")
    if token:
        await request.state.db.execute(
            delete(SessionToken).where(
                SessionToken.digest == hashlib.sha256(token.encode()).hexdigest()
            )
        )
    response.delete_cookie(
        "luma_session",
        path="/api",
        secure=request.app.state.settings.production,
        httponly=True,
        samesite="lax",
    )
    return {"authenticated": False}


@router.get("/state")
async def get_state(request: Request) -> dict[str, Any]:
    return await state(request.state.db)


@router.patch("/profile")
async def patch_profile(payload: dict[str, Any], request: Request) -> dict[str, Any]:
    row = await request.state.db.get(Record, "profile")
    assert row is not None
    row.data = Profile.model_validate({**row.data, **payload}).model_dump(mode="json")
    return dict(row.data)


@router.get("/weather")
async def weather(request: Request) -> dict[str, Any]:
    row = await request.state.db.get(Record, "profile")
    result: dict[str, Any] = await request.app.state.providers.weather(
        row.data["city"] if row else "Prague"
    )
    return result


@router.get("/integrations")
async def integrations(request: Request) -> list[dict[str, str]]:
    result: list[dict[str, str]] = request.app.state.providers.statuses()
    return result


def editable_connections(request: Request) -> None:
    if request.app.state.settings.demo_mode:
        raise HTTPException(403, "Sign in to an owner-protected workspace to connect accounts.")


@router.get("/integrations/setup")
async def integration_setup(request: Request) -> dict[str, Any]:
    return {
        **request.app.state.providers.connections.setup(),
        **request.app.state.providers.spotify.setup(),
    }


@router.post("/integrations/google/configure")
async def configure_google(body: GoogleConfiguration, request: Request) -> dict[str, bool]:
    editable_connections(request)
    request.app.state.providers.connections.configure_google(body)
    return {"configured": True}


@router.post("/integrations/google/authorize")
async def authorize_google(request: Request, response: Response) -> dict[str, str]:
    editable_connections(request)
    settings = request.app.state.settings
    origin = request.headers.get("origin")
    if origin and origin != settings.app_public_url:
        raise HTTPException(
            409, "Open Luma at " + settings.app_public_url + " before connecting Google."
        )
    token = request.cookies.get("luma_session", "")
    url = request.app.state.providers.connections.authorize(token)
    # Upgrade an existing pre-OAuth Strict cookie without changing the server session.
    response.set_cookie(
        "luma_session",
        token,
        httponly=True,
        secure=settings.production,
        samesite="lax",
        path="/api",
        max_age=settings.session_ttl_seconds,
    )
    return {"url": url}


@router.get("/integrations/google/callback")
async def google_callback(
    request: Request, state: str = "", code: str = "", error: str = ""
) -> Response:
    editable_connections(request)
    providers = request.app.state.providers
    outcome = "connected"
    try:
        await providers.connections.callback(
            providers.http, state, code, request.cookies.get("luma_session", ""), error
        )
    except (HTTPException, httpx.HTTPError):
        outcome = "failed"
    return RedirectResponse(
        request.app.state.settings.app_public_url + "/?google=" + outcome + "#settings",
        status_code=303,
        headers={"Referrer-Policy": "no-referrer"},
    )


@router.post("/integrations/spotify/configure")
async def configure_spotify(body: SpotifyConfiguration, request: Request) -> dict[str, bool]:
    editable_connections(request)
    await request.app.state.providers.spotify.configure(body)
    return {"configured": True}


@router.post("/integrations/spotify/authorize")
async def authorize_spotify(request: Request) -> dict[str, str]:
    editable_connections(request)
    origin = request.headers.get("origin")
    if origin and origin != request.app.state.settings.app_public_url:
        raise HTTPException(
            409,
            "Open Luma at "
            + request.app.state.settings.app_public_url
            + " before connecting Spotify.",
        )
    return {
        "url": await request.app.state.providers.spotify.authorize(
            request.cookies.get("luma_session", "")
        )
    }


@router.get("/integrations/spotify/callback")
async def spotify_callback(
    request: Request, state: str = "", code: str = "", error: str = ""
) -> Response:
    editable_connections(request)
    providers = request.app.state.providers
    outcome = "connected"
    try:
        await providers.spotify.callback(
            providers.http, state, code, request.cookies.get("luma_session", ""), error
        )
    except (HTTPException, httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        outcome = "failed"
    return RedirectResponse(
        request.app.state.settings.app_public_url + "/?spotify=" + outcome + "#settings",
        status_code=303,
        headers={"Referrer-Policy": "no-referrer"},
    )


@router.get("/integrations/spotify/recent")
async def spotify_recent(request: Request) -> dict[str, Any]:
    providers: Providers = request.app.state.providers
    return await providers.spotify.recent(providers.http)


@router.post("/integrations/notion/configure")
async def configure_notion(body: NotionConfiguration, request: Request) -> dict[str, bool]:
    editable_connections(request)
    providers = request.app.state.providers
    await providers.connections.configure_notion(providers.http, body)
    return {"connected": True}


@router.delete("/integrations/{provider}/connection")
async def disconnect_provider(provider: str, request: Request) -> dict[str, bool]:
    editable_connections(request)
    if provider == "spotify":
        await request.app.state.providers.spotify.disconnect()
    else:
        request.app.state.providers.connections.disconnect(provider)
    return {"disconnected": True}


@router.post("/integrations/{provider}/sync")
async def sync(provider: str, request: Request) -> dict[str, Any]:
    providers = request.app.state.providers
    if provider not in ("google", "notion"):
        raise HTTPException(404, "Unknown integration")
    async with asyncio.timeout(60):
        result: dict[str, Any] = await (
            providers.sync_google(request.state.db)
            if provider == "google"
            else providers.sync_notion(request.state.db)
        )
    return result


@router.get("/shopping/recommendations", response_model=list[ShoppingRecommendation])
async def recommendations(request: Request, wish_id: str | None = None) -> list[dict[str, Any]]:
    if wish_id is not None:
        await get_record(request.state.db, "wishlist", wish_id)
    return await shopping(request.state.db, wish_id)


@router.get("/assistant/status")
async def assistant_status(request: Request) -> dict[str, Any]:
    assistant = request.app.state.assistant
    return {
        "mode": assistant.mode,
        "model": assistant.settings.openai_model if assistant.client else "deterministic-v1",
        "capabilities": [
            "summary",
            "search",
            "add_task",
            "complete_task",
            "delete_task_with_approval",
            "create_item",
            "update_item",
            "checkin_habit",
        ],
        "voice_configured": bool(assistant.client),
        "retrieval": "local_hashed_embeddings_pgvector"
        if request.app.state.database.engine.dialect.name == "postgresql"
        else "local_hashed_embeddings",
        "cost_tracking": "configured_rates"
        if assistant.settings.openai_input_cost_per_million is not None
        else "tokens_only",
    }


@router.post("/assistant/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest, request: Request) -> ChatResponse:
    result: ChatResponse = await request.app.state.assistant.chat(
        request.state.db, payload.message, payload.conversation_id
    )
    return result


@router.post("/assistant/approve", response_model=ChatResponse)
async def approve(payload: ApproveRequest, request: Request) -> ChatResponse:
    result: ChatResponse = await request.app.state.assistant.approve(
        request.state.db, payload.approval_id, payload.approved
    )
    return result


@router.get("/assistant/conversations/{conversation_id}")
async def conversation(conversation_id: str, request: Request) -> dict[str, Any]:
    row = await request.state.db.get(Conversation, conversation_id)
    if row is None:
        raise HTTPException(404, "Conversation not found")
    return {"id": row.id, "messages": row.messages}


@router.post("/habits/{item_id}/checkin")
async def checkin(item_id: str, payload: Checkin, request: Request) -> dict[str, Any]:
    row = await get_record(request.state.db, "habits", item_id)
    days = set(row.data["days"])
    day = payload.date.isoformat()
    days.symmetric_difference_update({day})
    row.data = {**row.data, "days": sorted(days)}
    row.updated_at = now()
    await index_record(request.state.db, row)
    return {"id": row.id, **row.data}


async def get_record(db: AsyncSession, collection: str, item_id: str) -> Record:
    if collection not in COLLECTIONS:
        raise HTTPException(404, "Unknown collection")
    row = await db.get(Record, item_id)
    if row is None or row.collection != collection:
        raise HTTPException(404, "Item not found")
    return row


@router.post("/{collection}", status_code=201)
async def create(collection: str, payload: dict[str, Any], request: Request) -> dict[str, Any]:
    if collection not in COLLECTIONS:
        raise HTTPException(404, "Unknown collection")
    row = Record(
        id=uid(),
        collection=collection,
        data=COLLECTIONS[collection].model_validate(payload).model_dump(mode="json"),
    )
    request.state.db.add(row)
    await index_record(request.state.db, row)
    return {"id": row.id, **row.data}


@router.patch("/{collection}/{item_id}")
async def patch(
    collection: str, item_id: str, payload: dict[str, Any], request: Request
) -> dict[str, Any]:
    row = await get_record(request.state.db, collection, item_id)
    row.data = (
        COLLECTIONS[collection].model_validate({**row.data, **payload}).model_dump(mode="json")
    )
    row.updated_at = now()
    await index_record(request.state.db, row)
    return {"id": row.id, **row.data}


@router.delete("/{collection}/{item_id}", status_code=204)
async def remove(collection: str, item_id: str, request: Request) -> Response:
    row = await get_record(request.state.db, collection, item_id)
    await request.state.db.delete(row)
    await request.state.db.execute(delete(Document).where(Document.id == row.id))
    return Response(status_code=204)

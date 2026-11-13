import asyncio
import json
import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import RequestResponseEndpoint
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api import router
from app.assistant import Assistant
from app.config import Settings
from app.db import Database
from app.integrations import Providers
from app.seed import seed
from app.speech import router as speech_router
from app.voice import router as voice_router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    database = Database(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        await database.initialize()
        async with database.sessions() as db:
            await database.lock(db)
            await seed(db, settings.seed_demo_data and not settings.production)
            await db.commit()
        yield
        await app.state.providers.http.aclose()
        if app.state.assistant.client:
            await app.state.assistant.client.close()
        await database.engine.dispose()

    app = FastAPI(
        title="Luma Life OS",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if settings.production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.production else "/openapi.json",
    )

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        # Never echo form credentials or submitted private data in validation errors.
        return JSONResponse(
            status_code=422,
            content={
                "detail": [
                    {"loc": error["loc"], "msg": error["msg"], "type": error["type"]}
                    for error in exc.errors()
                ]
            },
        )

    audit = logging.getLogger("luma.audit")
    if not audit.handlers:
        audit.addHandler(logging.StreamHandler())
    audit.setLevel(logging.INFO)
    audit.propagate = False

    @app.middleware("http")
    async def audit_request(request: Request, call_next: RequestResponseEndpoint) -> Response:
        started = time.monotonic()
        request_id = str(uuid4())
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-ID"] = request_id
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
            return response
        finally:
            route = request.scope.get("route")
            audit.info(
                json.dumps(
                    {
                        "event": "http_request",
                        "request_id": request_id,
                        "method": request.method,
                        "route": getattr(route, "name", "unmatched"),
                        "status": status,
                        "elapsed_ms": round((time.monotonic() - started) * 1000),
                    }
                )
            )

    app.state.settings = settings
    app.state.database = database
    app.state.providers = Providers(settings)
    app.state.assistant = Assistant(settings)
    app.state.speech_slots = asyncio.Semaphore(2)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "Idempotency-Key"],
    )
    if settings.production:
        from urllib.parse import urlparse

        app.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=[urlparse(o).hostname or "localhost" for o in settings.origins]
            + ["localhost", "127.0.0.1"],
        )
    app.include_router(router)
    app.include_router(voice_router)
    app.include_router(speech_router)
    return app


app = create_app()

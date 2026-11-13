"""Authenticated reply narration; never invokes tools or changes workspace data."""

import asyncio

from fastapi import APIRouter, HTTPException, Request, Response
from openai import OpenAIError
from pydantic import Field

from app.api import authenticated
from app.models import StrictModel

router = APIRouter()


class SpeechRequest(StrictModel):
    text: str = Field(min_length=1, max_length=3000)


@router.post("/api/assistant/speech")
async def speech(body: SpeechRequest, request: Request) -> Response:
    settings = request.app.state.settings
    origin = request.headers.get("origin")
    if (origin and origin not in settings.origins) or request.headers.get(
        "sec-fetch-site"
    ) == "cross-site":
        raise HTTPException(403, "Origin not allowed")
    async with request.app.state.database.sessions() as db:
        if not await authenticated(db, request.cookies.get("luma_session"), settings.demo_mode):
            raise HTTPException(401, "Authentication required")
    client = request.app.state.assistant.client
    if client is None:
        raise HTTPException(
            409, "Spoken replies need an OpenAI connection. Your written reply is still available."
        )
    slots = request.app.state.speech_slots
    if slots.locked():
        raise HTTPException(
            429, "Luma is preparing another spoken reply. Please try again shortly."
        )
    try:
        async with slots, asyncio.timeout(45):
            # No automatic retry: replay is an explicit user action, and narration
            # must never repeat a tool or hold the workspace's database write lock.
            result = await client.with_options(max_retries=0, timeout=40).audio.speech.create(
                model=settings.openai_speech_model,
                voice="marin",
                input=body.text,
                response_format="mp3",
                instructions="Speak warmly and naturally, at a calm conversational pace. Read the supplied text faithfully without adding anything.",
            )
            data = result.content
            if not data or len(data) > 10_000_000:
                raise HTTPException(
                    502, "The spoken reply was unavailable. You can still read the answer."
                )
            return Response(data, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})
    except (OpenAIError, TimeoutError):
        raise HTTPException(
            502,
            "Luma could not prepare audio right now. Your written reply is safe; try Listen again.",
        ) from None

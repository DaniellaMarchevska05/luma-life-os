import hashlib
import math
import re
import sqlite3
import uuid
from datetime import UTC, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import JSON, Float, String, Text, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.config import Settings


def uid() -> str:
    return str(uuid.uuid4())


def now() -> str:
    return datetime.now(UTC).isoformat()


def is_sqlite_busy(error: OperationalError) -> bool:
    """Recognize lock contention without masking other database failures."""
    code = getattr(error.orig, "sqlite_errorcode", None)
    return isinstance(code, int) and (code & 0xFF) in (
        sqlite3.SQLITE_BUSY,
        sqlite3.SQLITE_LOCKED,
    )


class Base(DeclarativeBase):
    pass


class Record(Base):
    __tablename__ = "records"
    id: Mapped[str] = mapped_column(String(160), primary_key=True, default=uid)
    collection: Mapped[str] = mapped_column(String(40), index=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    updated_at: Mapped[str] = mapped_column(String(40), default=now)


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[str] = mapped_column(String(160), primary_key=True)
    content: Mapped[str] = mapped_column(Text)
    embedding: Mapped[list[float]] = mapped_column(JSON().with_variant(Vector(256), "postgresql"))


class SessionToken(Base):
    __tablename__ = "sessions"
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires_at: Mapped[float] = mapped_column(Float)


class Operation(Base):
    __tablename__ = "operations"
    key: Mapped[str] = mapped_column(String(160), primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    response: Mapped[dict[str, Any]] = mapped_column(JSON)
    status: Mapped[int]


class Conversation(Base):
    __tablename__ = "conversations"
    id: Mapped[str] = mapped_column(String(100), primary_key=True, default=uid)
    messages: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)


class Approval(Base):
    __tablename__ = "approvals"
    id: Mapped[str] = mapped_column(String(100), primary_key=True, default=uid)
    conversation_id: Mapped[str] = mapped_column(String(100))
    plan: Mapped[dict[str, Any]] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    expires_at: Mapped[float] = mapped_column(Float)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)


class Run(Base):
    __tablename__ = "runs"
    id: Mapped[str] = mapped_column(String(100), primary_key=True, default=uid)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[str] = mapped_column(String(40), default=now)


def embed(content: str) -> list[float]:
    """Deterministic hashed bag-of-words embedding; no private data leaves the server."""
    vector = [0.0] * 256
    for token in re.findall(r"\w+", content.lower()):
        digest = hashlib.sha256(token.encode()).digest()
        vector[int.from_bytes(digest[:2], "big") % 256] += 1.0
    length = math.sqrt(sum(x * x for x in vector)) or 1
    return [x / length for x in vector]


class Database:
    def __init__(self, settings: Settings):
        # Bound contention while another request holds the single-writer transaction.
        connect_args = {"timeout": 5.0} if settings.database_url.startswith("sqlite") else {}
        self.engine = create_async_engine(
            settings.database_url, pool_pre_ping=True, connect_args=connect_args
        )
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)

    async def initialize(self) -> None:
        async with self.engine.begin() as conn:
            if self.engine.dialect.name == "postgresql":
                await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            await conn.run_sync(Base.metadata.create_all)

    async def lock(self, session: AsyncSession) -> None:
        # One owner: serialize mutations across workers, including approval replay.
        if self.engine.dialect.name == "sqlite":
            await session.execute(text("BEGIN IMMEDIATE"))
        else:
            await session.execute(text("SELECT pg_advisory_xact_lock(742091)"))


async def index_record(db: AsyncSession, record: Record) -> None:
    if record.collection == "profile":
        return
    content = f"{record.collection}: " + " ".join(str(v) for v in record.data.values())
    document = await db.get(Document, record.id)
    if document:
        document.content, document.embedding = content, embed(content)
    else:
        db.add(Document(id=record.id, content=content, embedding=embed(content)))


async def retrieve(db: AsyncSession, query: str, limit: int = 6) -> list[dict[str, Any]]:
    vector = embed(query)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        # pgvector SQL distance; matching SQLite fallback uses the same representation.
        stmt = select(Document).order_by(Document.embedding.op("<=>")(vector)).limit(limit)
        docs = list((await db.scalars(stmt)).all())
    else:
        docs = list((await db.scalars(select(Document))).all())
        docs.sort(
            key=lambda d: sum(a * b for a, b in zip(vector, d.embedding, strict=True)), reverse=True
        )
    return [
        {"id": d.id, "content": d.content}
        for d in docs[:limit]
        if sum(a * b for a, b in zip(vector, d.embedding, strict=True)) > 0
    ]


async def state(db: AsyncSession) -> dict[str, Any]:
    from app.models import COLLECTIONS, Profile, read_data

    result: dict[str, Any] = {name: [] for name in COLLECTIONS}
    result["profile"] = Profile().model_dump(mode="json")
    for row in (await db.scalars(select(Record).order_by(Record.id))).all():
        if row.collection == "profile":
            result["profile"] = read_data(row.collection, row.data)
        elif row.collection in result:
            result[row.collection].append({"id": row.id, **read_data(row.collection, row.data)})
    return result

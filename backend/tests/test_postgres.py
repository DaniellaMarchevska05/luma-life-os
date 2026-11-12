import os

import pytest

from app.config import Settings
from app.db import Database, Record, index_record, retrieve, uid


@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="Set TEST_DATABASE_URL to a dedicated pgvector test database",
)
async def test_postgresql_pgvector_transaction() -> None:
    settings = Settings(database_url=os.environ["TEST_DATABASE_URL"], _env_file=None)
    database = Database(settings)
    await database.initialize()
    ident = uid()
    async with database.sessions() as db:
        await database.lock(db)
        row = Record(
            id=ident,
            collection="stickers",
            data={"title": "quasar-" + ident, "content": "quasar ceramic pottery"},
        )
        db.add(row)
        await index_record(db, row)
        await db.flush()
        matches = await retrieve(db, "quasar-" + ident)
        assert matches and matches[0]["id"] == ident
        await db.rollback()
    async with database.sessions() as db:
        assert await db.get(Record, ident) is None
    await database.engine.dispose()

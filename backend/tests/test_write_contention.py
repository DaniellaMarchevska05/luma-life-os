import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.config import Settings
from app.db import is_sqlite_busy
from app.main import create_app


def test_contended_write_is_retryable_and_does_not_consume_idempotency_key(tmp_path: Path) -> None:
    path = tmp_path / "contention.db"
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{path}",
        demo_mode=True,
        openai_api_key="",
        _env_file=None,
    )
    with TestClient(create_app(settings)) as client:
        headers = {"Idempotency-Key": "contended-create"}
        payload = {"title": "Create after the other writer finishes"}
        with sqlite3.connect(path) as other_writer:
            other_writer.execute("BEGIN IMMEDIATE")
            response = client.post("/api/tasks", json=payload, headers=headers)
            assert response.status_code == 503
            assert response.headers["retry-after"] == "1"
            assert "No changes were saved" in response.json()["detail"]
            assert str(path) not in response.text
            assert not any(
                task["title"] == payload["title"]
                for task in client.get("/api/state").json()["tasks"]
            )
            other_writer.rollback()

        first = client.post("/api/tasks", json=payload, headers=headers)
        replay = client.post("/api/tasks", json=payload, headers=headers)
        assert first.status_code == replay.status_code == 201
        assert first.json() == replay.json()
        matching = [
            task
            for task in client.get("/api/state").json()["tasks"]
            if task["title"] == payload["title"]
        ]
        assert matching == [first.json()]


def test_busy_classifier_does_not_hide_other_database_errors() -> None:
    for code in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED, sqlite3.SQLITE_BUSY | (2 << 8)):
        cause = sqlite3.OperationalError("locked")
        cause.sqlite_errorcode = code
        assert is_sqlite_busy(OperationalError("BEGIN IMMEDIATE", {}, cause))
    cause = sqlite3.OperationalError("disk I/O error")
    cause.sqlite_errorcode = sqlite3.SQLITE_IOERR
    assert not is_sqlite_busy(OperationalError("BEGIN IMMEDIATE", {}, cause))
    assert not is_sqlite_busy(OperationalError("BEGIN IMMEDIATE", {}, RuntimeError("locked")))

import asyncio
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.accounts import ACCOUNT_ID, hash_password, verify_password
from app.config import Settings
from app.db import Record
from app.main import create_app

BOOTSTRAP = "temporary-workspace-secret"
PASSWORD = "three calm mornings together"
NEW_PASSWORD = "four bright evenings together"


@pytest.fixture
def owner(tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/owner.db",
        owner_password=BOOTSTRAP,
        demo_mode=False,
        _env_file=None,
    )
    with TestClient(create_app(settings)) as client:
        yield client


def register(owner: TestClient, **values: str) -> httpx.Response:
    return owner.post(
        "/api/auth/register",
        json={"username": "Daniella", "password": PASSWORD, "setup_password": BOOTSTRAP, **values},
    )


def test_create_account_preserves_workspace_and_disables_temporary_login(owner: TestClient) -> None:
    assert owner.post("/api/auth/login", json={"password": BOOTSTRAP}).status_code == 200
    before = owner.get("/api/state").json()
    old_cookie = owner.cookies.get("luma_session")
    response = register(owner)
    assert response.status_code == 200
    assert response.json()["username"] == "daniella"
    assert "httponly" in response.headers["set-cookie"].lower()
    assert owner.get("/api/state").json() == before
    assert owner.get("/api/auth/account").json()["username"] == "daniella"
    new_cookie = owner.cookies.get("luma_session")
    owner.cookies.clear()
    owner.cookies.set("luma_session", old_cookie)
    assert owner.get("/api/state").status_code == 401
    owner.cookies.clear()
    assert owner.post("/api/auth/login", json={"password": BOOTSTRAP}).status_code == 401
    assert owner.post("/api/auth/login", json={"password": PASSWORD}).status_code == 401
    assert (
        owner.post("/api/auth/login", json={"username": "wrong", "password": PASSWORD}).status_code
        == 401
    )
    assert (
        owner.post(
            "/api/auth/login", json={"username": " Daniella ", "password": PASSWORD}
        ).status_code
        == 200
    )
    assert owner.get("/api/state").json() == before
    assert register(owner).status_code == 409
    owner.cookies.clear()
    owner.cookies.set("luma_session", new_cookie)
    assert owner.get("/api/auth/account").json()["registered"] is True


def test_registration_needs_existing_access_and_allowed_origin(owner: TestClient) -> None:
    assert register(owner, setup_password="wrong").status_code == 401
    assert owner.get("/api/auth/account").json() == {
        "registered": False,
        "username": None,
        "demo_mode": False,
    }
    assert (
        owner.post(
            "/api/auth/register",
            json={"username": "daniella", "password": PASSWORD, "setup_password": BOOTSTRAP},
            headers={"Origin": "https://evil.example"},
        ).status_code
        == 403
    )
    assert owner.post("/api/auth/login", json={"password": BOOTSTRAP}).status_code == 200
    assert register(owner, setup_password="").status_code == 200


def test_password_change_revokes_other_sessions_and_old_password(owner: TestClient) -> None:
    assert register(owner).status_code == 200
    old_cookie = owner.cookies.get("luma_session")
    before = owner.get("/api/state").json()
    assert (
        owner.post(
            "/api/auth/password", json={"current_password": "wrong", "password": NEW_PASSWORD}
        ).status_code
        == 403
    )
    assert owner.get("/api/state").status_code == 200
    assert (
        owner.post(
            "/api/auth/password", json={"current_password": PASSWORD, "password": NEW_PASSWORD}
        ).status_code
        == 200
    )
    assert owner.get("/api/state").json() == before
    owner.cookies.clear()
    owner.cookies.set("luma_session", old_cookie)
    assert owner.get("/api/state").status_code == 401
    owner.cookies.clear()
    assert (
        owner.post(
            "/api/auth/login", json={"username": "daniella", "password": PASSWORD}
        ).status_code
        == 401
    )
    assert (
        owner.post(
            "/api/auth/login", json={"username": "daniella", "password": NEW_PASSWORD}
        ).status_code
        == 200
    )


def test_credentials_never_leave_internal_store(owner: TestClient) -> None:
    assert register(owner).status_code == 200

    async def read() -> str:
        async with owner.app.state.database.sessions() as db:
            row = await db.get(Record, ACCOUNT_ID)
            assert row is not None
            assert row.collection == "internal"
            records = (await db.scalars(select(Record))).all()
            assert all(PASSWORD not in str(r.data) for r in records)
            return str(row.data["password_hash"])

    encoded = owner.portal.call(read)
    assert encoded.startswith("scrypt-v1:")
    for path in ("/api/state", "/api/auth/account", "/api/auth/status"):
        output = owner.get(path).text
        assert encoded not in output
        assert PASSWORD not in output
        assert "password_hash" not in output
    assert owner.patch(f"/api/tasks/{ACCOUNT_ID}", json={"title": "overwrite"}).status_code == 404
    owner.post("/api/auth/logout")
    assert owner.get("/api/auth/account").json()["username"] is None


def test_validation_rate_limit_and_demo_rejection(owner: TestClient, client: TestClient) -> None:
    assert register(client).status_code == 409
    for values in ({"password": "short"}, {"username": "a b"}, {"username": "x"}):
        response = register(owner, **values)
        assert response.status_code == 422
        assert BOOTSTRAP not in response.text
    for _ in range(10):
        assert register(owner, setup_password="wrong").status_code == 401
    assert register(owner).status_code == 429


def test_password_spaces_are_preserved_and_hashes_are_salted(owner: TestClient) -> None:
    password = "  my own quiet afternoon  "
    assert register(owner, password=password).status_code == 200
    owner.post("/api/auth/logout")
    assert (
        owner.post(
            "/api/auth/login", json={"username": "daniella", "password": password.strip()}
        ).status_code
        == 401
    )
    assert (
        owner.post(
            "/api/auth/login", json={"username": "daniella", "password": password}
        ).status_code
        == 200
    )

    async def check() -> None:
        first, second = await hash_password(password), await hash_password(password)
        assert first != second
        assert await verify_password(password, first)
        assert not await verify_password("wrong", first)

    asyncio.run(check())


def test_account_survives_restart(tmp_path: Path) -> None:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/persist.db",
        owner_password=BOOTSTRAP,
        _env_file=None,
    )
    with TestClient(create_app(settings)) as first:
        assert register(first).status_code == 200
    with TestClient(create_app(settings)) as second:
        assert (
            second.post(
                "/api/auth/login", json={"username": "daniella", "password": PASSWORD}
            ).status_code
            == 200
        )
        assert register(second).status_code == 409

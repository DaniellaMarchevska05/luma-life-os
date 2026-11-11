from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.catalogue import CATALOGUE, ITEM_FAMILIES, ITEM_IMAGES
from app.config import Settings
from app.db import Record
from app.main import create_app
from app.models import READ_DEFAULTS


def test_read_defaults_preserve_legacy_json(client: TestClient) -> None:
    async def legacy_records() -> dict[str, dict[str, object]]:
        async with client.app.state.database.sessions() as db:
            originals = {}
            for collection, defaults in READ_DEFAULTS.items():
                row = await db.scalar(select(Record).where(Record.collection == collection))
                assert row is not None
                row.data = {k: v for k, v in row.data.items() if k not in defaults}
                row.data = {**row.data, "legacy_extra": {"retained": True}}
                originals[row.id] = dict(row.data)
            await db.commit()
            return originals

    assert client.portal is not None
    originals = client.portal.call(legacy_records)
    state = client.get("/api/state").json()
    for collection, defaults in READ_DEFAULTS.items():
        rows = [state[collection]] if collection == "profile" else state[collection]
        row = next(row for row in rows if "legacy_extra" in row)
        assert all(row[key] == value for key, value in defaults.items())
        assert row["legacy_extra"] == {"retained": True}

    async def stored_records_unchanged() -> None:
        async with client.app.state.database.sessions() as db:
            for ident, original in originals.items():
                row = await db.get(Record, ident)
                assert row is not None and row.data == original

    client.portal.call(stored_records_unchanged)


def test_refinement_fields_persist_restart(tmp_path: Path) -> None:
    settings = Settings(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/fields.db", demo_mode=True, _env_file=None
    )
    created = {}
    with TestClient(create_app(settings)) as client:
        for collection, body in {
            "books": {
                "title": "Book",
                "author": "Author",
                "total_pages": 100,
                "text_color": "#AABBCC",
            },
            "stickers": {"title": "Note", "shape": "ticket", "width": 360, "x": 120, "y": 90},
            "wishlist": {
                "title": "Mug",
                "query": "ceramic mug",
                "url": "https://example.com/listing?q=1",
                "image_url": "https://example.com/photo.png",
            },
        }.items():
            response = client.post(f"/api/{collection}", json=body)
            assert response.status_code == 201, response.text
            created[collection] = response.json()
        assert created["wishlist"]["max_price"] is None
        assert client.patch("/api/profile", json={"weekly_workout_goal": 0}).status_code == 200
        patched = client.patch(
            f"/api/stickers/{created['stickers']['id']}", json={"shape": "circle", "width": 140}
        )
        assert patched.status_code == 200
        created["stickers"] = patched.json()
        assert created["stickers"]["x"] == 120 and created["stickers"]["y"] == 90
    with TestClient(create_app(settings)) as client:
        state = client.get("/api/state").json()
        assert state["profile"]["weekly_workout_goal"] == 0
        for collection, item in created.items():
            assert item in state[collection]


@pytest.mark.parametrize(
    ("collection", "field", "values"),
    [
        ("books", "text_color", ["red", "#fff", "#123456;display:none", "#GG0000", None]),
        ("stickers", "shape", ["star", None]),
        ("stickers", "width", [139, 361, 180.5, True, "180", None]),
        ("profile", "weekly_workout_goal", [-1, 22, 1.5, True, "3", None]),
        ("wishlist", "max_price", [-1, 10000001, "NaN", "Infinity"]),
    ],
)
def test_invalid_refinement_fields(
    client: TestClient, collection: str, field: str, values: list[object]
) -> None:
    state = client.get("/api/state").json()
    url = (
        "/api/profile"
        if collection == "profile"
        else f"/api/{collection}/{state[collection][0]['id']}"
    )
    before = state[collection]
    for value in values:
        assert client.patch(url, json={field: value}).status_code == 422
    assert client.get("/api/state").json()[collection] == before


@pytest.mark.parametrize("field", ["url", "image_url"])
def test_wishlist_url_security_and_no_server_fetch(client: TestClient, field: str) -> None:
    base = {"title": "Mug", "query": "mug"}
    for invalid in [
        "javascript:alert(1)",
        "data:text/html,test",
        "file:///etc/passwd",
        "//evil.test/image",
        "/local.png",
        "https://user:secret@example.com/a",
        "https://example.com/\npath",
        "https://example.com/a b",
        "https:\\evil.test",
        "https://example.com/" + "x" * 2048,
    ]:
        assert client.post("/api/wishlist", json={**base, field: invalid}).status_code == 422
    with patch("httpx.AsyncClient.request", new_callable=AsyncMock) as network:
        for valid in ["", None, "http://127.0.0.1/private", "https://example.com/a?q=b#c"]:
            response = client.post("/api/wishlist", json={**base, field: valid})
            assert response.status_code == 201, response.text
            assert response.json()[field] == (valid or "")
            assert (
                client.get(
                    "/api/shopping/recommendations", params={"wish_id": response.json()["id"]}
                ).status_code
                == 200
            )
        network.assert_not_awaited()


def test_shopping_matches_each_wish_without_category_fallback(client: TestClient) -> None:
    wishes = {}
    for title in [
        "Xmas tree",
        "Christmas pillow",
        "Ceramic vase",
        "Unknown spaceship",
        "Ceramic mug",
        "Reading lamp",
        "Dusty rose knit cardigan",
        "Chestnut crossbody bag",
        "Book stand",
        "Christmas lamp",
        "Water bottle",
        "Yoga blocks",
    ]:
        response = client.post(
            "/api/wishlist", json={"title": title, "query": title, "category": "Home"}
        )
        assert response.status_code == 201
        wishes[title] = response.json()
    expected = {
        "Xmas tree": ("tree", 0),
        "Christmas pillow": ("pillow", 1),
        "Ceramic vase": (None, None),
        "Unknown spaceship": (None, None),
        "Ceramic mug": ("mug", 2),
        "Reading lamp": ("lamp", 3),
        "Dusty rose knit cardigan": ("cardigan", 4),
        "Chestnut crossbody bag": ("bag", 5),
        "Book stand": (None, None),
        "Christmas lamp": (None, None),
        "Water bottle": (None, None),
        "Yoga blocks": (None, None),
    }
    all_results = client.get("/api/shopping/recommendations").json()
    assert len({r["id"] for r in all_results}) == len(all_results)
    assert all(r["image"] == "/art/shopping-samples.png" for r in all_results)
    assert all(r["image_index"] is not None and r["image_alt"] for r in all_results)
    for title, wish in wishes.items():
        endpoint = f"/api/shopping/recommendations?wish_id={wish['id']}"
        results = client.get(endpoint).json()
        assert results == client.get(endpoint).json()
        assert results == [r for r in all_results if r["wishlist_id"] == wish["id"]]
        family, image_index = expected[title]
        if family is None:
            assert results == []
            continue
        assert len(results) == 1
        if image_index is not None:
            assert any(r["image_index"] == image_index for r in results)
        for result in results:
            item_id = result["id"].rsplit("-", 1)[1]
            assert ITEM_FAMILIES[item_id] == family
            assert result["wishlist_title"] == title and result["query"] == title
            assert result["is_demo"] is True
            assert "No budget set" in result["reason"]
            if result["image"]:
                assert result["image"] == "/art/shopping-samples.png"
                assert result["image_index"] == ITEM_IMAGES[item_id][0]
                assert "Sample" in result["image_alt"]
                representative_titles = {
                    "02": "Cream mushroom table lamp",
                    "04": "Dusty rose knit cardigan",
                    "05": "Chestnut crossbody bag",
                }
                if item_id in representative_titles:
                    expected_title = representative_titles[item_id]
                    assert result["title"] == f"Unbranded · {expected_title}"
                    assert expected_title.lower() in result["image_alt"]
            else:
                assert result["image_index"] is None
    assert client.get("/api/shopping/recommendations?wish_id=missing").status_code == 404
    assert client.get("/api/shopping/recommendations?wish_id=profile").status_code == 404
    assert len(CATALOGUE) == 6
    assert {str(item["id"]) for item in CATALOGUE} == {"01", "02", "04", "05", "19", "20"}
    assert set(ITEM_FAMILIES) == set(ITEM_IMAGES) == {str(item["id"]) for item in CATALOGUE}


def test_shopping_budget_and_outbound_query(client: TestClient) -> None:
    from urllib.parse import parse_qs, urlsplit

    wish = client.post(
        "/api/wishlist", json={"title": "Mug", "query": "mug", "max_price": 20}
    ).json()
    url = f"/api/shopping/recommendations?wish_id={wish['id']}"
    results = client.get(url).json()
    assert len(results) == 1
    assert results[0]["price"] <= 20
    assert "Within" in results[0]["reason"]
    for result in results:
        parsed = urlsplit(result["url"])
        assert parsed.scheme == "https" and parsed.netloc == "www.vinted.cz"
        assert parse_qs(parsed.query) == {"search_text": ["mug"]}
    assert client.patch(f"/api/wishlist/{wish['id']}", json={"max_price": 0}).status_code == 200
    assert all("Above your €0 budget" in r["reason"] for r in client.get(url).json())
    assert client.patch(f"/api/wishlist/{wish['id']}", json={"max_price": None}).status_code == 200
    assert all("No budget set" in r["reason"] for r in client.get(url).json())

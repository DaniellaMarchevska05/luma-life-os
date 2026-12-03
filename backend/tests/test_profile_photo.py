import base64
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image


def avatar(width: int = 64, height: int = 64, format: str = "JPEG") -> str:
    buffer = BytesIO()
    Image.new("RGB", (width, height), "#b67b93").save(buffer, format=format)
    return f"data:image/{format.lower()};base64," + base64.b64encode(buffer.getvalue()).decode()


def test_profile_photo_persists_survives_other_edits_and_can_be_removed(client: TestClient) -> None:
    original = client.get("/api/state").json()["profile"]
    assert original["photo"] is None
    photo = avatar()
    response = client.patch("/api/profile", json={"photo": photo})
    assert response.status_code == 200
    assert response.json()["photo"] == photo
    assert client.get("/api/state").json()["profile"]["photo"] == photo
    assert client.patch("/api/profile", json={"name": "Photo owner"}).json()["photo"] == photo
    assert client.patch("/api/profile", json={"photo": None}).status_code == 200
    saved = client.get("/api/state").json()["profile"]
    assert saved["photo"] is None
    assert saved["name"] == "Photo owner"
    assert saved["city"] == original["city"]


@pytest.mark.parametrize(
    "photo",
    [
        "https://example.com/photo.jpg",
        "javascript:alert(1)",
        "data:image/svg+xml;base64,PHN2Zy8+",
        "data:image/jpeg;base64,not base64!",
        "data:image/jpeg;base64," + base64.b64encode(b"not a photograph").decode(),
        "data:image/jpeg;base64," + "A" * 80_000,
        avatar(format="PNG"),
        avatar(257, 64),
        avatar(64, 257),
        avatar()[:-60],
    ],
)
def test_invalid_photos_do_not_change_profile_or_echo_image_data(
    client: TestClient, photo: str
) -> None:
    before = client.get("/api/state").json()["profile"]
    response = client.patch("/api/profile", json={"photo": photo, "name": "Should not save"})
    assert response.status_code == 422
    assert photo not in response.text
    assert client.get("/api/state").json()["profile"] == before

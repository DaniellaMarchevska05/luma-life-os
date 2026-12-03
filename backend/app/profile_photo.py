import base64
import binascii
from io import BytesIO

from PIL import Image, UnidentifiedImageError


def validate_profile_photo(value: str | None) -> str | None:
    """Accept only small JPEG avatars; never fetch URLs or accept active image formats."""
    if value is None:
        return None
    prefix = "data:image/jpeg;base64,"
    if not value.startswith(prefix):
        raise ValueError("Profile photo must be a JPEG avatar")
    try:
        raw = base64.b64decode(value[len(prefix) :], validate=True)
        with Image.open(BytesIO(raw), formats=["JPEG"]) as photo:
            if not (1 <= photo.width <= 256 and 1 <= photo.height <= 256):
                raise ValueError("Profile photo must be at most 256 pixels per side")
            photo.load()
    except (binascii.Error, OSError, UnidentifiedImageError, Image.DecompressionBombError):
        raise ValueError("Profile photo could not be read; choose another image") from None
    return value

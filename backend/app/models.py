from datetime import date as Date
from typing import Annotated, Any, Literal, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    TypeAdapter,
    field_validator,
    model_validator,
)

from app.profile_photo import validate_profile_photo

Title = Annotated[str, Field(min_length=1, max_length=240)]
Color = Annotated[str, Field(min_length=1, max_length=32)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


class Task(StrictModel):
    title: Title
    completed: bool = False
    priority: Literal["low", "medium", "high"] = "medium"
    due_date: Date | None = None
    category: Annotated[str, Field(max_length=80)] = "Personal"


class Event(StrictModel):
    title: Title
    start: AwareDatetime
    end: AwareDatetime
    source: Literal["local", "google"] = "local"
    color: Color = "sage"

    @model_validator(mode="after")
    def chronological(self) -> Self:
        if self.end <= self.start:
            raise ValueError("end must be after start")
        return self


class Habit(StrictModel):
    title: Title
    color: Color = "sage"
    days: list[Date] = Field(default_factory=list, max_length=10000)


class Book(StrictModel):
    title: Title
    author: Annotated[str, Field(min_length=1, max_length=240)]
    pages: int = Field(default=0, ge=0)
    total_pages: int = Field(gt=0)
    color: Color = "lavender"
    text_color: str = Field(default="#292329", pattern=r"^#[0-9a-fA-F]{6}$")
    status: Literal["reading", "finished", "wishlist"] = "reading"

    @model_validator(mode="after")
    def progress(self) -> Self:
        if self.pages > self.total_pages:
            raise ValueError("pages cannot exceed total_pages")
        return self


class Measurement(StrictModel):
    date: Date
    waist: float = Field(gt=0, le=500)
    hips: float = Field(gt=0, le=500)
    glutes: float = Field(gt=0, le=500)


class Workout(StrictModel):
    date: Date
    title: Title
    duration: int = Field(gt=0, le=1440)


class Sticker(StrictModel):
    title: Title
    content: str = Field(default="", max_length=10000)
    color: Literal["butter", "sage", "lavender", "peach", "blue"] = "butter"
    x: float = Field(default=0, ge=-10000, le=10000)
    y: float = Field(default=0, ge=-10000, le=10000)
    rotation: float = Field(default=0, ge=-360, le=360)
    shape: Literal["rectangle", "rounded", "circle", "ticket"] = "rectangle"
    width: int = Field(default=180, ge=140, le=360, strict=True)


class Wishlist(StrictModel):
    title: Title
    query: str = Field(min_length=1, max_length=500)
    max_price: float | None = Field(default=None, ge=0, le=10000000)
    category: str = Field(default="Lifestyle", max_length=80)
    url: str = Field(default="", max_length=2048)
    image_url: str = Field(default="", max_length=2048)

    @field_validator("url", "image_url", mode="before")
    @classmethod
    def safe_link(cls, value: Any) -> str:
        # These are display-only references: never resolve or fetch them on the server.
        if value is None or value == "":
            return ""
        if not isinstance(value, str) or any(ord(char) <= 32 or ord(char) == 127 for char in value):
            raise ValueError("URL must not contain whitespace or control characters")
        if "\\" in value or not value.lower().startswith(("http://", "https://")):
            raise ValueError("URL must be absolute HTTP(S)")
        parsed = TypeAdapter(HttpUrl).validate_python(value)
        if parsed.username is not None or parsed.password is not None:
            raise ValueError("URL must not include credentials")
        return str(parsed)


class FocusSession(StrictModel):
    started_at: AwareDatetime
    duration: int = Field(ge=0, le=1440)
    completed: bool = False


class Profile(StrictModel):
    name: Title = "Daniella"
    city: Title = "Prague"
    reading_goal: int = Field(default=24, ge=0, le=10000)
    weekly_workout_goal: int = Field(default=3, ge=0, le=21, strict=True)
    photo: str | None = Field(default=None, max_length=80_000)

    @field_validator("photo")
    @classmethod
    def safe_photo(cls, value: str | None) -> str | None:
        return validate_profile_photo(value)


class ShoppingRecommendation(StrictModel):
    id: str
    wishlist_id: str
    wishlist_title: str
    query: str
    title: str
    price: float = Field(ge=0)
    currency: Literal["EUR"] = "EUR"
    source: Literal["Sample secondhand catalogue"] = "Sample secondhand catalogue"
    url: str
    image: Literal["/art/shopping-samples.png"] | None = None
    image_index: int | None = Field(default=None, ge=0, le=5)
    image_alt: str = ""
    reason: str
    is_demo: Literal[True] = True


READ_DEFAULTS: dict[str, dict[str, object]] = {
    "books": {"text_color": "#292329"},
    "stickers": {"shape": "rectangle", "width": 180},
    "wishlist": {"url": "", "image_url": "", "max_price": None},
    "profile": {"weekly_workout_goal": 3, "photo": None},
}


def read_data(collection: str, data: dict[str, Any]) -> dict[str, Any]:
    """Add missing fields without rewriting stored JSON or dropping legacy keys."""
    return {**READ_DEFAULTS.get(collection, {}), **data}


COLLECTIONS: dict[str, type[StrictModel]] = {
    "tasks": Task,
    "events": Event,
    "habits": Habit,
    "books": Book,
    "measurements": Measurement,
    "workouts": Workout,
    "stickers": Sticker,
    "wishlist": Wishlist,
    "focus_sessions": FocusSession,
}


class ChatRequest(StrictModel):
    message: str = Field(min_length=1, max_length=8000)
    conversation_id: str | None = Field(default=None, max_length=100)


class ApproveRequest(StrictModel):
    approval_id: str = Field(min_length=1, max_length=100)
    approved: bool


class Checkin(StrictModel):
    date: Date


class Login(StrictModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)
    username: str = Field(default="", max_length=128)
    password: str = Field(min_length=1, max_length=1024)


class ApprovalSummary(StrictModel):
    id: str
    summary: str
    details: list[str] = Field(default_factory=list)


class Action(StrictModel):
    tool: str
    status: Literal["completed", "not_found", "rejected"]
    result: dict[str, object]


class ChatResponse(StrictModel):
    message: str
    conversation_id: str
    actions: list[Action] = Field(default_factory=list)
    approval: ApprovalSummary | None = None
    mode: Literal["demo", "live"]

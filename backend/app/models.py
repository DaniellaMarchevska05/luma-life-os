from datetime import date as Date
from typing import Annotated, Literal, Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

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


class Wishlist(StrictModel):
    title: Title
    query: str = Field(min_length=1, max_length=500)
    max_price: float = Field(ge=0, le=10000000)
    category: str = Field(default="Lifestyle", max_length=80)


class FocusSession(StrictModel):
    started_at: AwareDatetime
    duration: int = Field(ge=0, le=1440)
    completed: bool = False


class Profile(StrictModel):
    name: Title = "Daniella"
    city: Title = "Prague"
    reading_goal: int = Field(default=24, ge=0, le=10000)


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
    password: str = Field(min_length=1, max_length=1024)


class ApprovalSummary(StrictModel):
    id: str
    summary: str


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

from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    environment: Literal["development", "test", "production"] = Field(
        default="development",
        validation_alias=AliasChoices("APP_ENV", "ENVIRONMENT", "environment"),
    )
    demo_mode: bool = False
    database_url: str = "sqlite+aiosqlite:///./luma.db"
    owner_password: str = ""
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000"
    session_ttl_seconds: int = 86400
    openai_api_key: str = ""
    openai_model: str = "gpt-4.1-mini"
    openai_speech_model: str = "gpt-4o-mini-tts"
    openai_realtime_model: str = "gpt-realtime"
    app_timezone: str = "Europe/Prague"
    openai_input_cost_per_million: float | None = None
    openai_output_cost_per_million: float | None = None
    app_public_url: str = "http://127.0.0.1:5173"
    provider_credentials_path: str = ".local/providers.json"
    google_access_token: str = ""
    google_calendar_id: str = "primary"
    notion_token: str = ""
    notion_database_id: str = ""
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"
    seed_demo_data: bool = True

    @field_validator("app_public_url")
    @classmethod
    def valid_app_url(cls, value: str) -> str:
        from urllib.parse import urlsplit

        url = urlsplit(value)
        if url.username or url.password or url.query or url.fragment or url.path not in ("", "/"):
            raise ValueError("APP_PUBLIC_URL must be an origin without a path or credentials")
        if url.scheme != "https" and not (
            url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1")
        ):
            raise ValueError("APP_PUBLIC_URL must use HTTPS, except for local development")
        if not url.hostname:
            raise ValueError("APP_PUBLIC_URL needs a hostname")
        return value.rstrip("/")

    @field_validator("app_timezone")
    @classmethod
    def valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("APP_TIMEZONE must be a valid IANA timezone") from exc
        return value

    @field_validator(
        "openai_input_cost_per_million", "openai_output_cost_per_million", mode="before"
    )
    @classmethod
    def empty_optional_cost(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @property
    def production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def origins(self) -> list[str]:
        return [s.strip() for s in self.allowed_origins.split(",") if s.strip()]

    @model_validator(mode="after")
    def secure_production(self) -> "Settings":
        if self.production:
            if not self.app_public_url.startswith("https://"):
                raise ValueError("Production requires HTTPS APP_PUBLIC_URL")
            if self.demo_mode or len(self.owner_password) < 16:
                raise ValueError(
                    "Production requires OWNER_PASSWORD >=16 characters and DEMO_MODE=false"
                )
            if not self.database_url.startswith("postgresql+asyncpg://"):
                raise ValueError("Production requires PostgreSQL via postgresql+asyncpg://")
            if not self.origins or any(not o.startswith("https://") for o in self.origins):
                raise ValueError("Production requires explicit HTTPS ALLOWED_ORIGINS")
        return self

from functools import lru_cache
from typing import Literal, Self
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    environment: Literal["development", "test", "production"] = "development"
    database_url: SecretStr
    database_transaction_pooler: bool = False
    redis_url: SecretStr = SecretStr("redis://localhost:6379/0")
    public_url: str = "http://localhost:5173"
    trusted_proxy_hops: int = Field(default=0, ge=0, le=5)

    session_ttl_days: int = 14
    max_monitors_per_user: int = 20
    min_interval_seconds: int = 60
    check_retention_days: int = 90

    worker_concurrency: int = 50
    allow_private_targets: bool = False

    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_from: str = "APIWatch <alerts@example.com>"

    @model_validator(mode="after")
    def _production_guards(self) -> Self:
        if self.is_production:
            if self.allow_private_targets:
                raise ValueError("ALLOW_PRIVATE_TARGETS must not be enabled in production")
            if not self.public_url.startswith("https://"):
                raise ValueError("PUBLIC_URL must use https in production")
        self.public_url = self.public_url.rstrip("/")
        return self

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def email_enabled(self) -> bool:
        return self.smtp_host is not None

    @property
    def async_database_url(self) -> str:
        """Accept the postgres:// URLs that Supabase and Render hand out."""
        parts = urlsplit(self.database_url.get_secret_value())
        # asyncpg spells libpq's sslmode as "ssl" and rejects options it does not know.
        query = {
            ("ssl" if key == "sslmode" else key): value
            for key, value in parse_qsl(parts.query)
            if key in {"ssl", "sslmode"}
        }
        return urlunsplit(("postgresql+asyncpg", parts.netloc, parts.path, urlencode(query), ""))


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]

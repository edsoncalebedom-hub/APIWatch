import pytest
from pydantic import ValidationError

from app.config import Settings

BASE = {"_env_file": None, "environment": "production", "public_url": "https://apiwatch.example"}


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        ("postgres://u:p%40s@h:5432/db", "postgresql+asyncpg://u:p%40s@h:5432/db"),
        (
            "postgresql://u:p@h/db?sslmode=require&channel_binding=require",
            "postgresql+asyncpg://u:p@h/db?ssl=require",
        ),
    ],
)
def test_database_url_is_normalised(given, expected):
    assert Settings(**BASE, database_url=given).async_database_url == expected


@pytest.mark.parametrize(
    "unsafe", [{"allow_private_targets": True}, {"public_url": "http://apiwatch.example"}]
)
def test_production_refuses_unsafe_settings(unsafe):
    with pytest.raises(ValidationError):
        Settings(**{**BASE, "database_url": "postgresql://h/db", **unsafe})


def test_secrets_are_not_printed():
    settings = Settings(**BASE, database_url="postgresql://u:hunter2@h/db")
    assert "hunter2" not in repr(settings)

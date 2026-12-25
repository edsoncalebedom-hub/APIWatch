import os
from collections.abc import AsyncIterator

# Must be set before the application reads its settings.
os.environ.update(
    ENVIRONMENT="test",
    DATABASE_URL=os.environ.get(
        "TEST_DATABASE_URL", "postgresql://apiwatch:apiwatch@localhost:5433/apiwatch_test"
    ),
    REDIS_URL=os.environ.get("TEST_REDIS_URL", "redis://localhost:6380/15"),
    ALLOW_PRIVATE_TARGETS="false",
    MAX_MONITORS_PER_USER="3",
    SMTP_HOST="",
)

import httpx
import pytest
from argon2 import PasswordHasher
from sqlalchemy import text

from app import security
from app.db import SessionLocal, engine, redis_client
from app.main import app
from app.models import Base
from app.services.checker import Checker

# Same algorithm at minimal cost; hashing strength is not what these tests measure.
security._hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)

HEADERS = {"X-APIWatch-Client": "test"}
PASSWORD = "correct horse battery"


@pytest.fixture(scope="session", autouse=True)
async def schema() -> AsyncIterator[None]:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()
    await redis_client.aclose()


@pytest.fixture(autouse=True)
async def clean() -> AsyncIterator[None]:
    yield
    async with engine.begin() as connection:
        await connection.execute(text("TRUNCATE users CASCADE"))
    await redis_client.flushdb()


@pytest.fixture
def sessions():
    return SessionLocal


@pytest.fixture
async def db():
    async with SessionLocal() as session:
        yield session


class Upstream:
    """A stand-in for monitored sites: answers whatever the test sets."""

    def __init__(self) -> None:
        self.status = 200
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return httpx.Response(self.status)


@pytest.fixture
def upstream() -> Upstream:
    return Upstream()


@pytest.fixture
async def checker(upstream: Upstream) -> AsyncIterator[Checker]:
    instance = Checker(httpx.MockTransport(upstream))
    app.state.checker = instance
    yield instance
    await instance.aclose()


@pytest.fixture
async def make_client(checker: Checker):
    clients: list[httpx.AsyncClient] = []

    async def make(email: str | None = None) -> httpx.AsyncClient:
        client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app), base_url="http://test/api/v1", headers=HEADERS
        )
        clients.append(client)
        if email:
            response = await client.post(
                "/auth/register", json={"name": "Test", "email": email, "password": PASSWORD}
            )
            assert response.status_code == 201, response.text
        return client

    yield make
    for client in clients:
        await client.aclose()


@pytest.fixture
async def client(make_client) -> httpx.AsyncClient:
    return await make_client("owner@example.com")

from collections.abc import AsyncIterator
from uuid import uuid4

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import Settings, get_settings


def build_engine(settings: Settings, pool_size: int = 5) -> AsyncEngine:
    connect_args: dict[str, object] = {}
    if settings.database_transaction_pooler:
        # A transaction pooler hands each transaction a different server connection,
        # so prepared statements must not be cached or share names.
        connect_args = {
            "statement_cache_size": 0,
            "prepared_statement_cache_size": 0,
            "prepared_statement_name_func": lambda: f"__aw_{uuid4()}__",
        }
    return create_async_engine(
        settings.async_database_url,
        pool_size=pool_size,
        max_overflow=5,
        pool_pre_ping=True,
        connect_args=connect_args,
    )


engine = build_engine(get_settings())
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)
redis_client: Redis = Redis.from_url(
    get_settings().redis_url.get_secret_value(),
    decode_responses=True,
    socket_connect_timeout=1,
    socket_timeout=1,
)


async def get_db() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session

from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.db import get_db, redis_client
from app.models import AuthSession, Monitor, User, utcnow
from app.security import hash_token
from app.services.checker import Checker
from app.services.ratelimit import RateLimiter

SettingsDep = Annotated[Settings, Depends(get_settings)]
Db = Annotated[AsyncSession, Depends(get_db)]

_limiter = RateLimiter(redis_client)


def get_limiter() -> RateLimiter:
    return _limiter


def get_checker(request: Request) -> Checker:
    return request.app.state.checker


Limiter = Annotated[RateLimiter, Depends(get_limiter)]
CheckerDep = Annotated[Checker, Depends(get_checker)]


def session_cookie_name(settings: Settings) -> str:
    # The __Host- prefix makes browsers insist on Secure, Path=/ and no Domain.
    return "__Host-apiwatch" if settings.is_production else "apiwatch_session"


def client_ip(request: Request, settings: SettingsDep) -> str:
    """The address added by the outermost proxy we trust; earlier entries are forgeable."""
    hops = settings.trusted_proxy_hops
    forwarded = [part.strip() for part in request.headers.get("x-forwarded-for", "").split(",")]
    if hops and len(forwarded) >= hops and forwarded[-hops]:
        return forwarded[-hops]
    return request.client.host if request.client else "unknown"


ClientIp = Annotated[str, Depends(client_ip)]


async def optional_user(request: Request, db: Db, settings: SettingsDep) -> User | None:
    token = request.cookies.get(session_cookie_name(settings))
    if not token:
        return None
    return await db.scalar(
        select(User)
        .join(AuthSession, AuthSession.user_id == User.id)
        .where(AuthSession.token_hash == hash_token(token), AuthSession.expires_at > utcnow())
    )


async def current_user(user: Annotated[User | None, Depends(optional_user)]) -> User:
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
    return user


OptionalUser = Annotated[User | None, Depends(optional_user)]
CurrentUser = Annotated[User, Depends(current_user)]


async def owned_monitor(monitor_id: UUID, user: CurrentUser, db: Db) -> Monitor:
    """404, not 403, for other people's monitors: their existence is not disclosed."""
    monitor = await db.scalar(
        select(Monitor).where(Monitor.id == monitor_id, Monitor.user_id == user.id)
    )
    if monitor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That monitor does not exist.")
    return monitor


OwnedMonitor = Annotated[Monitor, Depends(owned_monitor)]

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError
from sqlalchemy import text
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import get_settings
from app.db import SessionLocal, engine, redis_client
from app.routers import auth, insights, monitors
from app.services.checker import Checker
from app.worker import HEARTBEAT_KEY

settings = get_settings()
MAX_BODY_BYTES = 64 * 1024


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.checker = Checker(allow_private=settings.allow_private_targets)
    yield
    await app.state.checker.aclose()
    await redis_client.aclose()
    await engine.dispose()


app = FastAPI(
    title="APIWatch",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/api/docs",
    redoc_url=None,
    openapi_url=None if settings.is_production else "/api/openapi.json",
)


class BodyLimit:
    """Counts bytes as they arrive, so chunked uploads cannot dodge the limit."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        received = 0

        async def limited() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > MAX_BODY_BYTES:
                raise HTTPException(413, "Request too large.")
            return message

        await self.app(scope, limited, send)


app.add_middleware(BodyLimit)


@app.middleware("http")
async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        # CSRF: SameSite=Lax cookies plus a header that a cross-site page cannot set
        # without a CORS preflight, which this API never approves.
        origin = request.headers.get("origin")
        if request.headers.get("x-apiwatch-client") is None or (
            settings.is_production and origin is not None and origin != settings.public_url
        ):
            return JSONResponse({"detail": "Request blocked."}, status.HTTP_403_FORBIDDEN)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    # The default handler echoes the submitted value, which could be a password.
    detail = [{"loc": list(error["loc"]), "msg": error["msg"]} for error in exc.errors()]
    return JSONResponse({"detail": detail}, 422)


api = APIRouter(prefix="/api/v1")
api.include_router(auth.router)
api.include_router(monitors.router)
api.include_router(insights.router)
app.include_router(api)


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    """Liveness: the process answers."""
    return {"status": "ok"}


@app.get("/health/ready", tags=["health"])
async def ready(response: Response) -> dict[str, str]:
    """Readiness: dependencies answer, and a worker has checked in recently."""
    report = {"database": "ok", "redis": "ok", "worker": "ok"}
    try:
        async with SessionLocal() as db:
            await db.execute(text("SELECT 1"))
    except Exception:
        report["database"] = "unavailable"
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    try:
        if not await redis_client.exists(HEARTBEAT_KEY):
            report["worker"] = "not running"
    except (RedisError, OSError):
        # Rate limits fall back to memory, so the API itself stays usable.
        report["redis"], report["worker"] = "unavailable", "unknown"
    return report

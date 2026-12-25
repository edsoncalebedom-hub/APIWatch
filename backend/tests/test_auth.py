import re

import httpx
import pytest
from sqlalchemy import select, update

from app.main import app
from app.models import AuthSession, Notification, User
from tests.conftest import HEADERS, PASSWORD


async def test_register_login_logout(make_client, db):
    client = await make_client("Ada@Example.com")
    me = (await client.get("/auth/session")).json()["user"]
    assert me["email"] == "ada@example.com"
    assert "password_hash" not in me

    user = await db.scalar(select(User))
    assert user.password_hash.startswith("$argon2id$")
    stored = await db.scalar(select(AuthSession.token_hash))
    assert client.cookies["apiwatch_session"] != stored

    token = client.cookies["apiwatch_session"]
    assert (await client.post("/auth/logout")).status_code == 204
    # Logging out revokes the session itself, not only the browser's copy.
    client.cookies.set("apiwatch_session", token)
    assert (await client.get("/monitors")).status_code == 401

    other = await make_client()
    login = await other.post("/auth/login", json={"email": "ada@example.com", "password": PASSWORD})
    assert login.status_code == 200
    cookie = login.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


async def test_rejects_duplicates_and_bad_credentials(make_client):
    await make_client("a@example.com")
    client = await make_client()
    body = {"name": "B", "email": "A@example.com", "password": PASSWORD}
    assert (await client.post("/auth/register", json=body)).status_code == 409
    wrong = await client.post("/auth/login", json={"email": "a@example.com", "password": "nope"})
    unknown = await client.post("/auth/login", json={"email": "z@example.com", "password": "nope"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


async def test_validation_errors_do_not_echo_the_password(make_client):
    client = await make_client()
    response = await client.post(
        "/auth/register", json={"name": "A", "email": "a@example.com", "password": "hunter2"}
    )
    assert response.status_code == 422
    assert "hunter2" not in response.text


async def test_login_is_rate_limited_per_account(make_client):
    await make_client("a@example.com")
    client = await make_client()
    body = {"email": "a@example.com", "password": "wrong"}
    codes = [(await client.post("/auth/login", json=body)).status_code for _ in range(11)]
    assert codes == [401] * 10 + [429]
    blocked = await client.post("/auth/login", json={**body, "password": PASSWORD})
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) > 0


async def test_rate_limit_survives_redis_outage():
    from fastapi import HTTPException
    from redis.asyncio import Redis

    from app.services.ratelimit import RateLimiter

    limiter = RateLimiter(Redis(host="127.0.0.1", port=1))
    for _ in range(2):
        await limiter.hit("t", "x", limit=2, window=60)
    with pytest.raises(HTTPException):
        await limiter.hit("t", "x", limit=2, window=60)


async def test_state_changes_need_the_client_header(checker):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app), base_url="http://test/api/v1"
    ) as bare:
        response = await bare.post("/auth/login", json={"email": "a@example.com", "password": "x"})
    assert response.status_code == 403


async def test_oversized_bodies_are_refused_even_when_chunked(checker):
    async def chunks():
        for _ in range(100):
            yield b" " * 1024

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app), base_url="http://test/api/v1", headers=HEADERS
    ) as client:
        response = await client.post(
            "/auth/login", content=chunks(), headers={"content-type": "application/json"}
        )
    assert response.status_code == 413


async def latest_token(db, kind: str) -> str:
    body = await db.scalar(
        select(Notification.body)
        .where(Notification.kind == kind)
        .order_by(Notification.created_at.desc())
    )
    return re.search(r"#(\S+)", body)[1]


async def test_email_verification(client, db):
    token = await latest_token(db, "verify_email")
    assert (await client.post("/auth/verify-email", json={"token": token})).status_code == 204
    assert (await client.get("/auth/session")).json()["user"]["email_verified"] is True
    assert (await client.post("/auth/verify-email", json={"token": token})).status_code == 400


async def test_password_reset_is_single_use_and_ends_sessions(client, make_client, db):
    anonymous = await make_client()
    for email in ("owner@example.com", "nobody@example.com"):
        response = await anonymous.post("/auth/forgot-password", json={"email": email})
        assert (response.status_code, response.text) == (204, "")
    token = await latest_token(db, "reset_password")

    # A verification link must not work as a reset link.
    verify = await latest_token(db, "verify_email")
    body = {"token": verify, "password": "a brand new password"}
    assert (await anonymous.post("/auth/reset-password", json=body)).status_code == 400

    body["token"] = token
    assert (await anonymous.post("/auth/reset-password", json=body)).status_code == 204
    assert (await anonymous.post("/auth/reset-password", json=body)).status_code == 400
    assert (await client.get("/monitors")).status_code == 401
    login = {"email": "owner@example.com", "password": "a brand new password"}
    assert (await anonymous.post("/auth/login", json=login)).status_code == 200


async def test_change_password_signs_out_other_devices(client, make_client):
    second = await make_client()
    await second.post("/auth/login", json={"email": "owner@example.com", "password": PASSWORD})
    body = {"current_password": "wrong", "new_password": "a brand new password"}
    assert (await client.post("/auth/change-password", json=body)).status_code == 400
    body["current_password"] = PASSWORD
    assert (await client.post("/auth/change-password", json=body)).status_code == 204
    assert (await client.get("/monitors")).status_code == 200
    assert (await second.get("/monitors")).status_code == 401


async def test_expired_sessions_are_refused(client, db):
    await db.execute(update(AuthSession).values(expires_at=AuthSession.created_at))
    await db.commit()
    assert (await client.get("/monitors")).status_code == 401


async def test_delete_account(client, db):
    assert (
        await client.post("/auth/delete-account", json={"password": "wrong"})
    ).status_code == 400
    assert (
        await client.post("/auth/delete-account", json={"password": PASSWORD})
    ).status_code == 204
    assert await db.scalar(select(User)) is None

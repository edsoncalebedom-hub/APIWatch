import asyncio
from datetime import timedelta
from uuid import UUID

import pytest
from sqlalchemy import func, select, update

from app.config import get_settings
from app.models import Check, Incident, Monitor, Notification, User, utcnow
from app.services.checker import CheckResult
from app.services.mailer import deliver_pending
from app.services.monitoring import record_result
from app.worker import claim_due, purge_expired, run_job

TARGET = {"name": "Users API", "url": "https://api.example.com/users"}


async def create(client, **overrides) -> dict:
    response = await client.post("/monitors", json={**TARGET, **overrides})
    assert response.status_code == 201, response.text
    return response.json()


async def check(client, monitor: dict) -> dict:
    response = await client.post(f"/monitors/{monitor['id']}/check")
    assert response.status_code == 200, response.text
    return response.json()


async def test_requires_sign_in(make_client):
    client = await make_client()
    for path in ("/monitors", "/analytics/overview", "/incidents"):
        assert (await client.get(path)).status_code == 401


async def test_users_cannot_reach_each_other(client, make_client, upstream):
    monitor = await create(client, failure_threshold=1)
    upstream.status = 500
    await check(client, monitor)
    incident = (await client.get("/incidents")).json()[0]

    other = await make_client("other@example.com")
    base = f"/monitors/{monitor['id']}"
    assert (await other.get("/monitors")).json() == []
    assert (await other.get("/incidents")).json() == []
    assert (await other.get(f"/incidents?monitor_id={monitor['id']}")).json() == []
    assert (await other.get("/analytics/overview")).json()["total_checks"] == 0
    for method, path in [
        ("GET", base),
        ("PATCH", base),
        ("DELETE", base),
        ("POST", f"{base}/check"),
        ("GET", f"{base}/checks"),
        ("GET", f"{base}/analytics"),
        ("POST", f"/incidents/{incident['id']}/acknowledge"),
    ]:
        body = {"json": {"name": "x"}} if method == "PATCH" else {}
        assert (await other.request(method, path, **body)).status_code == 404, path
    assert (await client.get(base)).status_code == 200


@pytest.mark.parametrize(
    "overrides",
    [
        {"url": "http://169.254.169.254/"},
        {"url": "javascript:alert(1)"},
        {"interval_seconds": 5},
        {"timeout_seconds": 0},
        {"method": "DELETE"},
        {"name": "  "},
        {"name": "a\nBcc: x@example.com"},
        {"user_id": "00000000-0000-0000-0000-000000000000"},
    ],
)
async def test_rejects_invalid_monitors(client, overrides):
    assert (await client.post("/monitors", json={**TARGET, **overrides})).status_code == 422


async def test_patch_validates_too(client):
    monitor = await create(client)
    path = f"/monitors/{monitor['id']}"
    for body in ({"url": "http://localhost/"}, {"interval_seconds": 1}, {"name": None}):
        assert (await client.patch(path, json=body)).status_code == 422
    assert (await client.patch(path, json={"expected_status": 204})).json()[
        "expected_status"
    ] == 204
    assert (await client.patch(path, json={"expected_status": None})).json()[
        "expected_status"
    ] is None


async def test_monitor_limit_holds_under_concurrency(client):
    responses = await asyncio.gather(*(client.post("/monitors", json=TARGET) for _ in range(6)))
    assert sorted(r.status_code for r in responses) == [201] * 3 + [409] * 3


async def test_incident_lifecycle(client, upstream, db):
    await db.execute(update(User).values(email_verified_at=utcnow()))
    await db.commit()
    monitor = await create(client)
    assert monitor["status"] == "pending"

    first = await check(client, monitor)
    assert (first["ok"], first["status_code"], first["source"]) == (True, 200, "manual")

    upstream.status = 503
    failure = await check(client, monitor)
    assert failure["error"] == "Returned 503, expected a 2xx status"
    assert (await client.get("/incidents")).json() == []  # One blip is below the threshold.

    await check(client, monitor)
    await check(client, monitor)
    incidents = (await client.get("/incidents")).json()
    assert len(incidents) == 1
    assert incidents[0]["cause"] == "Returned 503, expected a 2xx status"
    # An outage starts at its first failure, not when the threshold was reached.
    assert incidents[0]["started_at"] == failure["checked_at"]
    assert (await client.get("/analytics/overview")).json()["monitors"]["down"] == 1

    acknowledged = await client.post(f"/incidents/{incidents[0]['id']}/acknowledge")
    assert acknowledged.json()["acknowledged_at"]

    upstream.status = 200
    await check(client, monitor)
    resolved = (await client.get("/incidents")).json()[0]
    assert resolved["resolution"] == "recovered"
    state = (await client.get(f"/monitors/{monitor['id']}")).json()
    assert state["status"] == "up"
    assert state["uptime_24h"] == pytest.approx(2 / 5)
    assert [c["ok"] for c in state["recent_checks"]] == [True, False, False, False, True]

    kinds = await db.scalars(
        select(Notification.kind)
        .where(Notification.kind.like("incident%"))
        .order_by(Notification.created_at)
    )
    assert kinds.all() == ["incident_opened", "incident_resolved"]


async def test_no_alerts_to_unverified_addresses(client, upstream, db):
    monitor = await create(client, failure_threshold=1)
    upstream.status = 500
    await check(client, monitor)
    count = await db.scalar(
        select(func.count()).select_from(Notification).where(Notification.kind != "verify_email")
    )
    assert count == 0


async def test_expected_status_and_slow_state(client, upstream, db):
    monitor = await create(client, expected_status=401, latency_threshold_ms=100)
    upstream.status = 401
    assert (await check(client, monitor))["ok"] is True
    row = await db.scalar(select(Monitor))
    slow = CheckResult(utcnow(), True, 401, 250, None)
    await record_result(db, row.id, row.revision, slow, "scheduled")
    assert (await client.get(f"/monitors/{monitor['id']}")).json()["status"] == "degraded"


async def test_pause_resolves_and_resume_restarts(client, upstream, sessions):
    monitor = await create(client, failure_threshold=1)
    upstream.status = 500
    await check(client, monitor)
    path = f"/monitors/{monitor['id']}"
    paused = (await client.patch(path, json={"is_active": False})).json()
    assert paused["status"] == "paused"
    assert (await client.get("/incidents")).json()[0]["resolution"] == "paused"
    assert (await client.post(f"{path}/check")).status_code == 409
    assert await claim_due(sessions, 10) == []
    assert (await client.patch(path, json={"is_active": True})).json()["status"] == "pending"
    assert len(await claim_due(sessions, 10)) == 1


async def test_result_for_an_old_target_is_dropped(client, sessions, checker, db):
    monitor = await create(client)
    [job] = await claim_due(sessions, 10)
    await client.patch(f"/monitors/{monitor['id']}", json={"url": "https://new.example.com/"})
    await run_job(sessions, checker, job)
    assert await db.scalar(select(func.count()).select_from(Check)) == 0


async def test_workers_never_claim_the_same_monitor(client, sessions, checker, db):
    for _ in range(3):
        await create(client)
    claims = await asyncio.gather(*(claim_due(sessions, 2) for _ in range(4)))
    ids = [job.monitor_id for jobs in claims for job in jobs]
    assert len(ids) == len(set(ids))
    ids += [job.monitor_id for job in await claim_due(sessions, 10)]
    assert len(ids) == len(set(ids)) == 3
    assert await claim_due(sessions, 10) == []
    monitor = await db.scalar(select(Monitor))
    assert monitor.next_check_at > utcnow() + timedelta(seconds=290)


async def test_concurrent_failures_open_one_incident(client, sessions, db):
    monitor = await create(client, failure_threshold=1)
    failure = CheckResult(utcnow(), False, 500, 10, "Returned 500")

    async def record():
        async with sessions() as session:
            await record_result(session, UUID(monitor["id"]), 1, failure, "scheduled")

    await asyncio.gather(*(record() for _ in range(5)))
    assert await db.scalar(select(func.count()).select_from(Incident)) == 1


async def seed(db, monitor_id: str, rows: list[tuple[float, bool, int]]) -> None:
    for hours_ago, ok, latency in rows:
        db.add(
            Check(
                monitor_id=UUID(monitor_id),
                checked_at=utcnow() - timedelta(hours=hours_ago),
                ok=ok,
                status_code=200 if ok else 500,
                latency_ms=latency,
                source="scheduled",
            )
        )
    await db.commit()


async def test_analytics(client, db):
    monitor = await create(client)
    await seed(db, monitor["id"], [(1, True, 100), (1, True, 300), (2, False, 5), (72, True, 900)])
    path = f"/monitors/{monitor['id']}/analytics"
    day = (await client.get(path)).json()
    assert (day["total_checks"], day["failed_checks"]) == (3, 1)
    assert day["uptime"] == pytest.approx(2 / 3)
    assert day["avg_latency_ms"] == 200  # The failed response's 5 ms is not counted.
    assert day["p95_latency_ms"] == 290
    assert sum(p["checks"] for p in day["series"]) == 3
    assert 47 <= len(day["series"]) <= 48
    assert any(p["avg_latency_ms"] is None and p["checks"] == 0 for p in day["series"])

    week = (await client.get(f"{path}?range=7d")).json()
    assert week["total_checks"] == 4
    assert (await client.get("/analytics/overview?range=7d")).json()["total_checks"] == 4
    assert (await client.get(f"{path}?range=1y")).status_code == 422


async def test_no_data_is_null_not_perfect(client):
    monitor = await create(client)
    assert monitor["uptime_24h"] is None
    assert (await client.get("/analytics/overview")).json()["uptime"] is None


async def test_check_history_pages(client, db):
    monitor = await create(client)
    await seed(db, monitor["id"], [(i / 10, True, i) for i in range(25)])
    path = f"/monitors/{monitor['id']}/checks"
    first = (await client.get(path)).json()
    second = (await client.get(f"{path}?before={first['next_before']}")).json()
    assert (len(first["items"]), len(second["items"])) == (20, 5)
    assert second["next_before"] is None


async def test_purge_keeps_recent_checks(client, db, sessions):
    monitor = await create(client)
    await seed(db, monitor["id"], [(1, True, 1), (24 * 91, True, 1)])
    await purge_expired(sessions, get_settings())
    assert await db.scalar(select(func.count()).select_from(Check)) == 1


async def test_email_outbox_retries_then_sends(client, db, sessions):
    settings = get_settings().model_copy(update={"smtp_host": "smtp.example.com"})
    sent: list[str] = []

    def broken(_, note):
        raise ConnectionError("down")

    await deliver_pending(sessions, settings, send=broken)
    note = await db.scalar(select(Notification))
    assert (note.status, note.attempts, note.last_error) == ("pending", 1, "ConnectionError")
    assert note.next_attempt_at > utcnow()
    assert await deliver_pending(sessions, settings, send=broken) == 0

    await db.execute(update(Notification).values(next_attempt_at=utcnow()))
    await db.commit()
    await deliver_pending(sessions, settings, send=lambda _, n: sent.append(n.recipient))
    await db.refresh(note)
    assert sent == ["owner@example.com"]
    assert note.status == "sent"
    assert "#" not in note.body  # The one-time link is not kept.


async def test_unconfigured_email_is_recorded_as_skipped(client, db, sessions):
    await deliver_pending(sessions, get_settings())
    assert await db.scalar(select(Notification.status)) == "skipped"


async def test_worker_runs_end_to_end(client, sessions, checker, db):
    from app.db import redis_client
    from app.worker import HEARTBEAT_KEY, Worker

    await create(client)
    worker = Worker(sessions, redis_client, checker, get_settings())
    task = asyncio.create_task(worker.run())
    for _ in range(100):
        await asyncio.sleep(0.05)
        if await db.scalar(select(func.count()).select_from(Check)):
            break
        await db.rollback()
    assert await redis_client.exists(HEARTBEAT_KEY)
    worker.stop()
    await asyncio.wait_for(task, 5)
    assert await db.scalar(select(Check.source)) == "scheduled"

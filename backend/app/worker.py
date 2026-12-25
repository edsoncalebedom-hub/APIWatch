"""Monitoring worker: `python -m app.worker`.

Postgres is the schedule. Due monitors are claimed with SKIP LOCKED, so any number
of workers can run side by side without checking the same monitor twice.
"""

import asyncio
import logging
import signal
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings, get_settings
from app.models import AuthSession, Check, EmailToken, Monitor, Notification, utcnow
from app.services.checker import Checker
from app.services.mailer import deliver_pending
from app.services.monitoring import record_result

log = logging.getLogger("apiwatch.worker")
HEARTBEAT_KEY = "apiwatch:worker:heartbeat"
PURGE_BATCH = 5_000


@dataclass(frozen=True, slots=True)
class Job:
    monitor_id: UUID
    revision: int
    url: str
    method: str
    timeout_seconds: int
    expected_status: int | None


async def claim_due(sessions: async_sessionmaker[AsyncSession], limit: int) -> list[Job]:
    """Take due monitors and book their next run in the same transaction.

    The next run counts from now rather than from the missed slot, so a worker that
    was offline resumes at a normal pace instead of firing a backlog.
    """
    async with sessions() as db:
        now = await db.scalar(select(func.now()))
        due = await db.scalars(
            select(Monitor)
            .where(Monitor.is_active, Monitor.next_check_at <= now)
            .order_by(Monitor.next_check_at)
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
        jobs = []
        for monitor in due:
            monitor.next_check_at = now + timedelta(seconds=monitor.interval_seconds)
            jobs.append(
                Job(
                    monitor.id,
                    monitor.revision,
                    monitor.url,
                    monitor.method,
                    monitor.timeout_seconds,
                    monitor.expected_status,
                )
            )
        await db.commit()
        return jobs


async def run_job(sessions: async_sessionmaker[AsyncSession], checker: Checker, job: Job) -> None:
    result = await checker.run(
        url=job.url,
        method=job.method,
        timeout_seconds=job.timeout_seconds,
        expected_status=job.expected_status,
    )
    async with sessions() as db:
        await record_result(db, job.monitor_id, job.revision, result, "scheduled")


async def purge_expired(sessions: async_sessionmaker[AsyncSession], settings: Settings) -> None:
    now = utcnow()
    cutoff = now - timedelta(days=settings.check_retention_days)
    async with sessions() as db:
        while True:
            # Small batches keep locks short on a large table.
            batch = select(Check.id).where(Check.checked_at < cutoff).limit(PURGE_BATCH)
            result = await db.execute(delete(Check).where(Check.id.in_(batch)))
            await db.commit()
            if result.rowcount < PURGE_BATCH:
                break
        await db.execute(delete(AuthSession).where(AuthSession.expires_at < now))
        await db.execute(delete(EmailToken).where(EmailToken.expires_at < now))
        await db.execute(
            delete(Notification).where(
                Notification.status != "pending", Notification.created_at < cutoff
            )
        )
        await db.commit()


class Worker:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        redis: Redis,
        checker: Checker,
        settings: Settings,
    ) -> None:
        self._sessions = sessions
        self._redis = redis
        self._checker = checker
        self._settings = settings
        self._stop = asyncio.Event()
        self._jobs: set[asyncio.Task[None]] = set()

    def stop(self) -> None:
        self._stop.set()

    async def run(self) -> None:
        log.info("Worker started")
        await asyncio.gather(
            self._every(1, self._dispatch),
            self._every(5, self._deliver),
            self._every(10, self._beat),
            self._every(3600, lambda: purge_expired(self._sessions, self._settings)),
        )
        if self._jobs:
            log.info("Finishing %s checks", len(self._jobs))
            await asyncio.wait(self._jobs, timeout=35)
        log.info("Worker stopped")

    async def _every(self, seconds: float, step) -> None:
        while not self._stop.is_set():
            try:
                await step()
            except Exception:
                # A database blip must not end monitoring; the next tick retries.
                log.exception("Worker step failed")
            try:
                await asyncio.wait_for(self._stop.wait(), seconds)
            except TimeoutError:
                continue

    async def _dispatch(self) -> None:
        free = self._settings.worker_concurrency - len(self._jobs)
        if free <= 0:
            return
        for job in await claim_due(self._sessions, free):
            task = asyncio.create_task(run_job(self._sessions, self._checker, job))
            self._jobs.add(task)
            task.add_done_callback(self._finished)

    def _finished(self, task: asyncio.Task[None]) -> None:
        self._jobs.discard(task)
        if not task.cancelled() and (error := task.exception()):
            log.error("Check could not be recorded", exc_info=error)

    async def _deliver(self) -> None:
        await deliver_pending(self._sessions, self._settings)

    async def _beat(self) -> None:
        try:
            await self._redis.set(HEARTBEAT_KEY, utcnow().isoformat(), ex=45)
        except (RedisError, OSError) as exc:
            log.warning("Heartbeat not recorded: %s", type(exc).__name__)


async def main() -> None:
    from app.db import build_engine, redis_client

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    # httpx logs full URLs, and a query string may hold a key.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    settings = get_settings()
    engine = build_engine(settings, pool_size=10)
    checker = Checker(allow_private=settings.allow_private_targets)
    worker = Worker(
        async_sessionmaker(engine, expire_on_commit=False), redis_client, checker, settings
    )
    loop = asyncio.get_running_loop()
    for name in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(name, worker.stop)
    try:
        await worker.run()
    finally:
        await checker.aclose()
        await redis_client.aclose()
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())

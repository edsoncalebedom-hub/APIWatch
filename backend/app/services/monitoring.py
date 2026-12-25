"""Turns check results into monitor state, incidents and notifications."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Check, Incident, Monitor, MonitorStatus, User, utcnow
from app.services import mailer
from app.services.checker import CheckResult


async def record_result(
    db: AsyncSession, monitor_id: UUID, revision: int, result: CheckResult, source: str
) -> Check | None:
    """Persist one result and advance the incident state machine, atomically.

    Returns None when the monitor was deleted, paused or retargeted while the
    request was in flight; that result no longer describes anything.
    """
    # The row lock serialises a scheduled and a manual check finishing together.
    monitor = await db.scalar(select(Monitor).where(Monitor.id == monitor_id).with_for_update())
    if monitor is None or monitor.revision != revision or not monitor.is_active:
        await db.rollback()
        return None

    check = Check(
        monitor_id=monitor.id,
        checked_at=result.checked_at,
        ok=result.ok,
        status_code=result.status_code,
        latency_ms=result.latency_ms,
        error=result.error,
        source=source,
    )
    db.add(check)

    monitor.last_checked_at = result.checked_at
    monitor.last_status_code = result.status_code
    monitor.last_latency_ms = result.latency_ms
    monitor.last_error = result.error

    if result.ok:
        await _on_success(db, monitor, result)
    else:
        await _on_failure(db, monitor, result)
    await db.commit()
    return check


async def _on_success(db: AsyncSession, monitor: Monitor, result: CheckResult) -> None:
    monitor.consecutive_failures = 0
    monitor.first_failure_at = None
    slow = (
        monitor.latency_threshold_ms is not None
        and result.latency_ms is not None
        and result.latency_ms > monitor.latency_threshold_ms
    )
    monitor.status = MonitorStatus.DEGRADED if slow else MonitorStatus.UP
    incident = await _open_incident(db, monitor.id)
    if incident is None:
        return
    incident.resolved_at = max(result.checked_at, incident.started_at)
    incident.resolution = "recovered"
    owner = await db.get_one(User, monitor.user_id)
    mailer.queue_incident_resolved(db, owner, monitor, incident)


async def _on_failure(db: AsyncSession, monitor: Monitor, result: CheckResult) -> None:
    monitor.consecutive_failures += 1
    monitor.first_failure_at = monitor.first_failure_at or result.checked_at
    if monitor.consecutive_failures < monitor.failure_threshold:
        return
    monitor.status = MonitorStatus.DOWN
    if await _open_incident(db, monitor.id) is not None:
        return
    incident = Incident(
        monitor_id=monitor.id,
        started_at=monitor.first_failure_at,
        cause=result.error or "The check failed",
    )
    db.add(incident)
    owner = await db.get_one(User, monitor.user_id)
    mailer.queue_incident_opened(db, owner, monitor, incident)


async def _open_incident(db: AsyncSession, monitor_id: UUID) -> Incident | None:
    return await db.scalar(
        select(Incident).where(Incident.monitor_id == monitor_id, Incident.resolved_at.is_(None))
    )


async def reset_state(
    db: AsyncSession, monitor: Monitor, *, resolution: str, now: datetime | None = None
) -> None:
    """Forget failure history after a pause or a change of target."""
    monitor.revision += 1
    monitor.consecutive_failures = 0
    monitor.first_failure_at = None
    monitor.last_error = None
    monitor.last_status_code = None
    monitor.last_latency_ms = None
    monitor.status = MonitorStatus.PENDING if monitor.is_active else MonitorStatus.PAUSED
    monitor.next_check_at = now or utcnow()
    await db.execute(
        update(Incident)
        .where(Incident.monitor_id == monitor.id, Incident.resolved_at.is_(None))
        .values(resolved_at=now or utcnow(), resolution=resolution)
    )

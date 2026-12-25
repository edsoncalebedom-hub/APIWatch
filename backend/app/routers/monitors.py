from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from app.deps import CheckerDep, CurrentUser, Db, Limiter, OwnedMonitor, SettingsDep
from app.models import Check, Monitor, User, utcnow
from app.schemas import (
    AnalyticsOut,
    CheckOut,
    CheckPage,
    MonitorIn,
    MonitorOut,
    MonitorPatch,
    RangeName,
)
from app.services.analytics import analytics, present_monitors
from app.services.monitoring import record_result, reset_state

router = APIRouter(prefix="/monitors", tags=["monitors"])

# Changing any of these changes what "up" means, so past failures stop counting.
_TARGET_FIELDS = {"url", "method", "expected_status"}


@router.get("")
async def list_monitors(user: CurrentUser, db: Db) -> list[MonitorOut]:
    monitors = await db.scalars(
        select(Monitor).where(Monitor.user_id == user.id).order_by(Monitor.created_at, Monitor.id)
    )
    return await present_monitors(db, monitors.all())


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_monitor(
    body: MonitorIn, user: CurrentUser, db: Db, settings: SettingsDep, limiter: Limiter
) -> MonitorOut:
    await limiter.hit("create-monitor", str(user.id), limit=60, window=3600)
    # Locking the owner makes the count and the insert one step under concurrency.
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())
    count = await db.scalar(
        select(func.count()).select_from(Monitor).where(Monitor.user_id == user.id)
    )
    if (count or 0) >= settings.max_monitors_per_user:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"You have reached the limit of {settings.max_monitors_per_user} monitors.",
        )
    monitor = Monitor(user_id=user.id, **body.model_dump())
    db.add(monitor)
    await db.commit()
    return (await present_monitors(db, [monitor]))[0]


@router.get("/{monitor_id}")
async def read_monitor(monitor: OwnedMonitor, db: Db) -> MonitorOut:
    return (await present_monitors(db, [monitor]))[0]


@router.patch("/{monitor_id}")
async def update_monitor(body: MonitorPatch, monitor: OwnedMonitor, db: Db) -> MonitorOut:
    # Lock against a check being recorded at the same moment.
    await db.refresh(monitor, with_for_update=True)
    changed = {
        field: value
        for field, value in body.model_dump(exclude_unset=True).items()
        if getattr(monitor, field) != value
    }
    for field, value in changed.items():
        setattr(monitor, field, value)
    if "is_active" in changed:
        await reset_state(db, monitor, resolution="paused")
    elif _TARGET_FIELDS & changed.keys():
        await reset_state(db, monitor, resolution="edited")
    elif "interval_seconds" in changed:
        soonest = utcnow() + timedelta(seconds=monitor.interval_seconds)
        monitor.next_check_at = min(monitor.next_check_at, soonest)
    await db.commit()
    return (await present_monitors(db, [monitor]))[0]


@router.delete("/{monitor_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_monitor(monitor: OwnedMonitor, db: Db) -> None:
    await db.delete(monitor)
    await db.commit()


@router.post("/{monitor_id}/check")
async def check_now(
    monitor: OwnedMonitor, db: Db, checker: CheckerDep, limiter: Limiter
) -> CheckOut:
    await limiter.hit("manual-check", str(monitor.user_id), limit=20, window=60)
    if not monitor.is_active:
        raise HTTPException(status.HTTP_409_CONFLICT, "Resume this monitor before checking it.")
    revision = monitor.revision
    target = {
        "url": monitor.url,
        "method": monitor.method,
        "timeout_seconds": monitor.timeout_seconds,
        "expected_status": monitor.expected_status,
    }
    monitor_id = monitor.id
    # Give the connection back while waiting on somebody else's server.
    await db.rollback()
    result = await checker.run(**target)
    check = await record_result(db, monitor_id, revision, result, "manual")
    if check is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "The monitor changed during the check.")
    return CheckOut.model_validate(check)


@router.get("/{monitor_id}/checks")
async def list_checks(
    monitor: OwnedMonitor,
    db: Db,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    before: Annotated[int | None, Query(ge=1)] = None,
) -> CheckPage:
    query = select(Check).where(Check.monitor_id == monitor.id)
    if before is not None:
        query = query.where(Check.id < before)
    rows = (await db.scalars(query.order_by(Check.id.desc()).limit(limit + 1))).all()
    items = [CheckOut.model_validate(row) for row in rows[:limit]]
    return CheckPage(items=items, next_before=items[-1].id if len(rows) > limit else None)


@router.get("/{monitor_id}/analytics")
async def monitor_analytics(
    monitor: OwnedMonitor, db: Db, range: RangeName = "24h"
) -> AnalyticsOut:
    return await analytics(db, range, user_id=monitor.user_id, monitor_id=monitor.id)

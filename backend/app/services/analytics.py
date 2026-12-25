from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import Integer, cast, func, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Check, Monitor, utcnow
from app.schemas import AnalyticsOut, MonitorOut, RangeName, RecentCheck, SeriesPoint

# (window, bucket): between 48 and 60 points on a chart.
RANGES: dict[RangeName, tuple[timedelta, timedelta]] = {
    "24h": (timedelta(hours=24), timedelta(minutes=30)),
    "7d": (timedelta(days=7), timedelta(hours=3)),
    "30d": (timedelta(days=30), timedelta(hours=12)),
}
RECENT_CHECKS = 30


def _failures() -> Any:
    return func.count().filter(~Check.ok)


async def analytics(
    db: AsyncSession, range_name: RangeName, *, user_id: UUID, monitor_id: UUID | None = None
) -> AnalyticsOut:
    window, bucket = RANGES[range_name]
    size = int(bucket.total_seconds())
    now = utcnow()
    # Buckets align to the clock, so points do not shuffle between refreshes.
    start = datetime.fromtimestamp((now - window).timestamp() // size * size + size, tz=now.tzinfo)

    scope = [Monitor.user_id == user_id, Check.checked_at >= start]
    if monitor_id is not None:
        scope.append(Check.monitor_id == monitor_id)
    joined = Check.__table__.join(Monitor.__table__, Check.monitor_id == Monitor.id)
    latency = Check.latency_ms
    # Failed responses are often fast error pages; counting them would flatter the average.
    healthy = Check.ok & latency.is_not(None)

    total, failed, average, p95 = (
        await db.execute(
            select(
                func.count(),
                _failures(),
                func.avg(latency).filter(healthy),
                func.percentile_cont(0.95).within_group(latency).filter(healthy),
            )
            .select_from(joined)
            .where(*scope)
        )
    ).one()

    slot = cast(func.floor(func.extract("epoch", Check.checked_at - start) / size), Integer)
    rows = await db.execute(
        select(slot.label("slot"), func.count(), _failures(), func.avg(latency).filter(healthy))
        .select_from(joined)
        .where(*scope)
        .group_by("slot")
    )
    by_slot = {row[0]: row for row in rows}
    series = []
    for index in range(int((now - start) / bucket) + 1):
        _, checks, failures, mean = by_slot.get(index, (index, 0, 0, None))
        series.append(
            SeriesPoint(
                t=start + bucket * index,
                checks=checks,
                failures=failures,
                avg_latency_ms=None if mean is None else round(float(mean), 1),
            )
        )
    return AnalyticsOut(
        range=range_name,
        bucket_seconds=size,
        total_checks=total,
        failed_checks=failed,
        uptime=(total - failed) / total if total else None,
        avg_latency_ms=None if average is None else round(float(average), 1),
        p95_latency_ms=None if p95 is None else round(float(p95), 1),
        series=series,
    )


async def present_monitors(db: AsyncSession, monitors: Sequence[Monitor]) -> list[MonitorOut]:
    """Attach 24-hour uptime and the latest checks, in two queries for any list length."""
    if not monitors:
        return []
    ids = [monitor.id for monitor in monitors]
    uptime: dict[UUID, float] = {
        monitor_id: (total - failed) / total
        for monitor_id, total, failed in await db.execute(
            select(Check.monitor_id, func.count(), _failures())
            .where(Check.monitor_id.in_(ids), Check.checked_at >= utcnow() - timedelta(hours=24))
            .group_by(Check.monitor_id)
        )
    }
    latest = (
        select(Check.checked_at, Check.ok, Check.latency_ms)
        .where(Check.monitor_id == Monitor.id)
        .order_by(Check.checked_at.desc())
        .limit(RECENT_CHECKS)
        .lateral("latest")
    )
    recent: dict[UUID, list[RecentCheck]] = defaultdict(list)
    for monitor_id, checked_at, ok, latency in await db.execute(
        select(Monitor.id, latest.c.checked_at, latest.c.ok, latest.c.latency_ms)
        .select_from(Monitor)
        .join(latest, true())
        .where(Monitor.id.in_(ids))
        .order_by(latest.c.checked_at)
    ):
        recent[monitor_id].append(RecentCheck(checked_at=checked_at, ok=ok, latency_ms=latency))

    return [
        MonitorOut.model_validate(monitor).model_copy(
            update={"uptime_24h": uptime.get(monitor.id), "recent_checks": recent[monitor.id]}
        )
        for monitor in monitors
    ]

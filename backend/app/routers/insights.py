from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.deps import CurrentUser, Db, SettingsDep
from app.models import Incident, Monitor, MonitorStatus, utcnow
from app.schemas import IncidentOut, MetaOut, OverviewOut, RangeName
from app.services.analytics import analytics

router = APIRouter(tags=["insights"])


def _present(incident: Incident, monitor_name: str) -> IncidentOut:
    return IncidentOut(
        id=incident.id,
        monitor_id=incident.monitor_id,
        monitor_name=monitor_name,
        started_at=incident.started_at,
        acknowledged_at=incident.acknowledged_at,
        resolved_at=incident.resolved_at,
        resolution=incident.resolution,
        cause=incident.cause,
    )


@router.get("/meta")
async def meta(settings: SettingsDep) -> MetaOut:
    """Limits the interface displays, so copy never drifts from configuration."""
    return MetaOut(
        max_monitors=settings.max_monitors_per_user,
        min_interval_seconds=settings.min_interval_seconds,
        retention_days=settings.check_retention_days,
        email_enabled=settings.email_enabled,
    )


@router.get("/analytics/overview")
async def overview(user: CurrentUser, db: Db, range: RangeName = "24h") -> OverviewOut:
    summary = await analytics(db, range, user_id=user.id)
    counts = {str(state): 0 for state in MonitorStatus}
    for state, count in await db.execute(
        select(Monitor.status, func.count())
        .where(Monitor.user_id == user.id)
        .group_by(Monitor.status)
    ):
        counts[state] = count
    open_incidents = await db.scalar(
        select(func.count())
        .select_from(Incident)
        .join(Monitor, Monitor.id == Incident.monitor_id)
        .where(Monitor.user_id == user.id, Incident.resolved_at.is_(None))
    )
    return OverviewOut(**summary.model_dump(), monitors=counts, open_incidents=open_incidents or 0)


@router.get("/incidents")
async def list_incidents(
    user: CurrentUser, db: Db, monitor_id: UUID | None = None
) -> list[IncidentOut]:
    """Open incidents first, then the most recent; at most 100."""
    query = (
        select(Incident, Monitor.name)
        .join(Monitor, Monitor.id == Incident.monitor_id)
        .where(Monitor.user_id == user.id)
        .order_by(Incident.resolved_at.is_not(None), Incident.started_at.desc())
        .limit(100)
    )
    if monitor_id is not None:
        query = query.where(Incident.monitor_id == monitor_id)
    return [_present(incident, name) for incident, name in await db.execute(query)]


@router.post("/incidents/{incident_id}/acknowledge")
async def acknowledge(incident_id: UUID, user: CurrentUser, db: Db) -> IncidentOut:
    row = (
        await db.execute(
            select(Incident, Monitor.name)
            .join(Monitor, Monitor.id == Incident.monitor_id)
            .where(Incident.id == incident_id, Monitor.user_id == user.id)
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That incident does not exist.")
    incident, name = row
    if incident.resolved_at is None and incident.acknowledged_at is None:
        incident.acknowledged_at = utcnow()
        await db.commit()
    return _present(incident, name)

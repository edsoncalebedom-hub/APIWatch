"""Request and response shapes. Mirrored by frontend/src/lib/types.ts."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.config import get_settings
from app.services.ssrf import UnsafeTarget, validate_url

RangeName = Literal["24h", "7d", "30d"]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


def _single_line(value: str) -> str:
    if not value.isprintable():
        raise ValueError("Remove line breaks and control characters")
    return value


Name = Annotated[ShortText, AfterValidator(_single_line)]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]
# Existing credentials are only length-capped, to bound hashing work.
AnyPassword = Annotated[str, StringConstraints(min_length=1, max_length=128)]
Email = Annotated[EmailStr, AfterValidator(lambda value: value.lower())]
Token = Annotated[str, StringConstraints(min_length=20, max_length=128)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Output(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Account ---------------------------------------------------------------


class RegisterIn(Input):
    name: Name
    email: Email
    password: Password


class LoginIn(Input):
    email: Email
    password: AnyPassword


class ProfileIn(Input):
    name: Name | None = None
    alerts_enabled: bool | None = None


class ChangePasswordIn(Input):
    current_password: AnyPassword
    new_password: Password


class PasswordIn(Input):
    password: AnyPassword


class ForgotPasswordIn(Input):
    email: Email


class ResetPasswordIn(Input):
    token: Token
    password: Password


class TokenIn(Input):
    token: Token


class UserOut(Output):
    id: UUID
    email: str
    name: str
    email_verified: bool
    alerts_enabled: bool
    created_at: datetime


class SessionOut(BaseModel):
    user: UserOut | None


class MetaOut(BaseModel):
    max_monitors: int
    min_interval_seconds: int
    retention_days: int
    email_enabled: bool


# --- Monitors --------------------------------------------------------------


def _check_url(value: str) -> str:
    try:
        return validate_url(value)
    except UnsafeTarget as exc:
        raise ValueError(str(exc)) from exc


MonitorUrl = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=2048), AfterValidator(_check_url)
]


class MonitorFields(Input):
    @field_validator("interval_seconds", check_fields=False)
    @classmethod
    def _interval_floor(cls, value: int | None) -> int | None:
        floor = get_settings().min_interval_seconds
        if value is not None and value < floor:
            raise ValueError(f"Must be at least {floor} seconds")
        return value


class MonitorIn(MonitorFields):
    name: Name
    url: MonitorUrl
    method: Literal["GET", "HEAD"] = "GET"
    expected_status: Annotated[int, Field(ge=100, le=599)] | None = None
    interval_seconds: Annotated[int, Field(le=86_400)] = 300
    timeout_seconds: Annotated[int, Field(ge=1, le=30)] = 10
    latency_threshold_ms: Annotated[int, Field(ge=1, le=30_000)] | None = None
    failure_threshold: Annotated[int, Field(ge=1, le=10)] = 2


class MonitorPatch(MonitorFields):
    name: Name | None = None
    url: MonitorUrl | None = None
    method: Literal["GET", "HEAD"] | None = None
    expected_status: Annotated[int, Field(ge=100, le=599)] | None = None
    interval_seconds: Annotated[int, Field(le=86_400)] | None = None
    timeout_seconds: Annotated[int, Field(ge=1, le=30)] | None = None
    latency_threshold_ms: Annotated[int, Field(ge=1, le=30_000)] | None = None
    failure_threshold: Annotated[int, Field(ge=1, le=10)] | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def _no_nulls_for_required(self) -> "MonitorPatch":
        nullable = {"expected_status", "latency_threshold_ms"}
        for field in self.model_fields_set - nullable:
            if getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self


class RecentCheck(BaseModel):
    checked_at: datetime
    ok: bool
    latency_ms: int | None


class MonitorOut(Output):
    id: UUID
    name: str
    url: str
    method: str
    expected_status: int | None
    interval_seconds: int
    timeout_seconds: int
    latency_threshold_ms: int | None
    failure_threshold: int
    is_active: bool
    status: str
    last_checked_at: datetime | None
    last_latency_ms: int | None
    last_status_code: int | None
    last_error: str | None
    created_at: datetime
    uptime_24h: float | None = None
    recent_checks: list[RecentCheck] = []


class CheckOut(Output):
    id: int
    checked_at: datetime
    ok: bool
    status_code: int | None
    latency_ms: int | None
    error: str | None
    source: str


class CheckPage(BaseModel):
    items: list[CheckOut]
    next_before: int | None


class IncidentOut(BaseModel):
    id: UUID
    monitor_id: UUID
    monitor_name: str
    started_at: datetime
    acknowledged_at: datetime | None
    resolved_at: datetime | None
    resolution: str | None
    cause: str


class SeriesPoint(BaseModel):
    t: datetime
    checks: int
    failures: int
    avg_latency_ms: float | None


class AnalyticsOut(BaseModel):
    range: RangeName
    bucket_seconds: int
    total_checks: int
    failed_checks: int
    uptime: float | None
    avg_latency_ms: float | None
    p95_latency_ms: float | None
    series: list[SeriesPoint]


class OverviewOut(AnalyticsOut):
    monitors: dict[str, int]
    open_incidents: int

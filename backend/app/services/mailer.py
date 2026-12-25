"""Transactional email: an outbox table filled by the app and drained by the worker."""

import asyncio
import logging
import smtplib
import ssl
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import formatdate
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings, get_settings
from app.models import Incident, Monitor, Notification, User, utcnow

log = logging.getLogger(__name__)
MAX_ATTEMPTS = 5
_REDACTED = "[Content removed after processing]"


def _queue(db: AsyncSession, user: User, kind: str, subject: str, body: str) -> None:
    db.add(
        Notification(user_id=user.id, kind=kind, recipient=user.email, subject=subject, body=body)
    )


def _wants_alerts(user: User) -> bool:
    # Unverified addresses may belong to somebody else.
    return user.alerts_enabled and user.email_verified_at is not None


def _stamp(moment: datetime) -> str:
    return moment.strftime("%d %b %Y, %H:%M:%S UTC")


def queue_incident_opened(
    db: AsyncSession, user: User, monitor: Monitor, incident: Incident
) -> None:
    if not _wants_alerts(user):
        return
    _queue(
        db,
        user,
        "incident_opened",
        f"Down: {monitor.name}",
        f"{monitor.name} is down.\n\n"
        f"Reason: {incident.cause}\n"
        f"URL: {monitor.url}\n"
        f"Since: {_stamp(incident.started_at)}\n\n"
        f"{get_settings().public_url}/app/monitors/{monitor.id}\n",
    )


def queue_incident_resolved(
    db: AsyncSession, user: User, monitor: Monitor, incident: Incident
) -> None:
    if not _wants_alerts(user) or incident.resolved_at is None:
        return
    duration = timedelta(
        seconds=round((incident.resolved_at - incident.started_at).total_seconds())
    )
    _queue(
        db,
        user,
        "incident_resolved",
        f"Recovered: {monitor.name}",
        f"{monitor.name} is responding again.\n\n"
        f"URL: {monitor.url}\n"
        f"Down for: {duration}\n\n"
        f"{get_settings().public_url}/app/monitors/{monitor.id}\n",
    )


def queue_verification(db: AsyncSession, user: User, token: str) -> None:
    # No user-supplied text here: anyone can enter anyone's address at sign-up.
    # Tokens travel in the fragment, which browsers never send to a server or log.
    _queue(
        db,
        user,
        "verify_email",
        "Confirm your email for APIWatch",
        "Confirm this address to receive incident alerts:\n\n"
        f"{get_settings().public_url}/verify-email#{token}\n\n"
        "The link works for 24 hours. If you did not create an account, ignore this email.\n",
    )


def queue_password_reset(db: AsyncSession, user: User, token: str) -> None:
    _queue(
        db,
        user,
        "reset_password",
        "Reset your APIWatch password",
        "Choose a new password here:\n\n"
        f"{get_settings().public_url}/reset-password#{token}\n\n"
        "The link works for 30 minutes. If you did not ask for this, ignore this email.\n",
    )


def send_smtp(settings: Settings, note: Notification) -> None:
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = note.recipient
    message["Subject"] = note.subject
    message["Date"] = formatdate()
    # Stable across retries, so mail systems can drop a duplicate delivery.
    message["Message-ID"] = f"<{note.id}@{urlsplit(settings.public_url).hostname}>"
    message.set_content(note.body)
    context = ssl.create_default_context()
    if settings.smtp_host is None:
        raise RuntimeError("SMTP is not configured")
    if settings.smtp_port == 465:
        client: smtplib.SMTP = smtplib.SMTP_SSL(
            settings.smtp_host, settings.smtp_port, timeout=15, context=context
        )
    else:
        client = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15)
    with client:
        if settings.smtp_port != 465:
            client.ehlo()
            if client.has_extn("starttls"):
                client.starttls(context=context)
            elif settings.is_production or settings.smtp_username:
                raise RuntimeError("The SMTP server does not offer TLS")
        if settings.smtp_username and settings.smtp_password:
            client.login(settings.smtp_username, settings.smtp_password.get_secret_value())
        client.send_message(message)


async def deliver_pending(
    sessions: async_sessionmaker[AsyncSession], settings: Settings, send=send_smtp, limit: int = 20
) -> int:
    """Send due emails one at a time. Returns how many were handled."""
    handled = 0
    while handled < limit:
        async with sessions() as db:
            note = await db.scalar(
                select(Notification)
                .where(Notification.status == "pending", Notification.next_attempt_at <= utcnow())
                .order_by(Notification.next_attempt_at)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            if note is None:
                return handled
            handled += 1
            if not settings.email_enabled:
                note.status = "skipped"
                note.last_error = "SMTP is not configured"
            else:
                note.attempts += 1
                try:
                    await asyncio.to_thread(send, settings, note)
                    note.status, note.sent_at, note.last_error = "sent", utcnow(), None
                except Exception as exc:
                    log.warning("Email %s failed (attempt %s): %s", note.id, note.attempts, exc)
                    note.last_error = type(exc).__name__
                    if note.attempts >= MAX_ATTEMPTS:
                        note.status = "failed"
                    note.next_attempt_at = utcnow() + timedelta(
                        seconds=30 * 4 ** (note.attempts - 1)
                    )
            if note.status != "pending" and note.kind in ("verify_email", "reset_password"):
                note.body = _REDACTED  # Do not keep working links at rest.
            await db.commit()
    return handled

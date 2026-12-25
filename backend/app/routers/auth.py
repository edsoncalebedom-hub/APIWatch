from datetime import timedelta

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.deps import (
    ClientIp,
    CurrentUser,
    Db,
    Limiter,
    OptionalUser,
    SettingsDep,
    session_cookie_name,
)
from app.models import AuthSession, EmailToken, TokenPurpose, User, utcnow
from app.schemas import (
    ChangePasswordIn,
    ForgotPasswordIn,
    LoginIn,
    PasswordIn,
    ProfileIn,
    RegisterIn,
    ResetPasswordIn,
    SessionOut,
    TokenIn,
    UserOut,
)
from app.security import hash_password, hash_token, needs_rehash, new_token, verify_password
from app.services import mailer

router = APIRouter(prefix="/auth", tags=["auth"])


def present(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.name,
        email_verified=user.email_verified_at is not None,
        alerts_enabled=user.alerts_enabled,
        created_at=user.created_at,
    )


def _start_session(db: AsyncSession, response: Response, settings: Settings, user: User) -> None:
    token, digest = new_token()
    lifetime = timedelta(days=settings.session_ttl_days)
    db.add(AuthSession(user_id=user.id, token_hash=digest, expires_at=utcnow() + lifetime))
    response.set_cookie(
        session_cookie_name(settings),
        token,
        max_age=int(lifetime.total_seconds()),
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        path="/",
    )


def _clear_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        session_cookie_name(settings),
        path="/",
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
    )


async def _issue_token(
    db: AsyncSession, user: User, purpose: TokenPurpose, lifetime: timedelta
) -> str:
    # Only the newest link of each kind works.
    await db.execute(
        delete(EmailToken).where(EmailToken.user_id == user.id, EmailToken.purpose == purpose)
    )
    token, digest = new_token()
    db.add(
        EmailToken(
            user_id=user.id, purpose=purpose, token_hash=digest, expires_at=utcnow() + lifetime
        )
    )
    return token


async def _redeem_token(db: AsyncSession, token: str, purpose: TokenPurpose) -> User:
    # DELETE ... RETURNING makes redemption single-use even under concurrent requests.
    user_id = await db.scalar(
        delete(EmailToken)
        .where(
            EmailToken.token_hash == hash_token(token),
            EmailToken.purpose == purpose,
            EmailToken.expires_at > utcnow(),
        )
        .returning(EmailToken.user_id)
    )
    if user_id is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "This link has expired or was already used."
        )
    return await db.get_one(User, user_id)


@router.get("/session")
async def read_session(user: OptionalUser) -> SessionOut:
    return SessionOut(user=present(user) if user else None)


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterIn,
    response: Response,
    db: Db,
    settings: SettingsDep,
    limiter: Limiter,
    ip: ClientIp,
) -> UserOut:
    await limiter.hit("register", ip, limit=10, window=3600)
    taken = HTTPException(
        status.HTTP_409_CONFLICT, "An account with this email already exists. Sign in instead."
    )
    if await db.scalar(select(User.id).where(User.email == body.email)):
        raise taken
    user = User(email=body.email, name=body.name, password_hash=await hash_password(body.password))
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as exc:
        raise taken from exc
    token = await _issue_token(db, user, TokenPurpose.VERIFY_EMAIL, timedelta(hours=24))
    mailer.queue_verification(db, user, token)
    _start_session(db, response, settings, user)
    await db.commit()
    return present(user)


@router.post("/login")
async def login(
    body: LoginIn,
    response: Response,
    db: Db,
    settings: SettingsDep,
    limiter: Limiter,
    ip: ClientIp,
) -> UserOut:
    await limiter.hit("login-ip", ip, limit=30, window=900)
    await limiter.hit("login-account", body.email, limit=10, window=900)
    user = await db.scalar(select(User).where(User.email == body.email))
    if not await verify_password(body.password, user.password_hash if user else None) or not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The email or password is incorrect.")
    if needs_rehash(user.password_hash):
        user.password_hash = await hash_password(body.password)
    _start_session(db, response, settings, user)
    await db.commit()
    return present(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, response: Response, db: Db, settings: SettingsDep) -> None:
    token = request.cookies.get(session_cookie_name(settings))
    if token:
        await db.execute(delete(AuthSession).where(AuthSession.token_hash == hash_token(token)))
        await db.commit()
    _clear_cookie(response, settings)


@router.patch("/me")
async def update_profile(body: ProfileIn, user: CurrentUser, db: Db) -> UserOut:
    if body.name is not None:
        user.name = body.name
    if body.alerts_enabled is not None:
        user.alerts_enabled = body.alerts_enabled
    await db.commit()
    return present(user)


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: ChangePasswordIn,
    response: Response,
    user: CurrentUser,
    db: Db,
    settings: SettingsDep,
    limiter: Limiter,
) -> None:
    await limiter.hit("password", str(user.id), limit=10, window=900)
    if not await verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is incorrect.")
    user.password_hash = await hash_password(body.new_password)
    # Sign out everywhere, then continue here with a fresh session.
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    _start_session(db, response, settings, user)
    await db.commit()


@router.post("/delete-account", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    body: PasswordIn,
    response: Response,
    user: CurrentUser,
    db: Db,
    settings: SettingsDep,
    limiter: Limiter,
) -> None:
    await limiter.hit("password", str(user.id), limit=10, window=900)
    if not await verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your password is incorrect.")
    await db.delete(user)
    await db.commit()
    _clear_cookie(response, settings)


@router.post("/forgot-password", status_code=status.HTTP_204_NO_CONTENT)
async def forgot_password(body: ForgotPasswordIn, db: Db, limiter: Limiter, ip: ClientIp) -> None:
    """Answers identically whether or not the account exists."""
    await limiter.hit("forgot-ip", ip, limit=10, window=3600)
    await limiter.hit("forgot-account", body.email, limit=3, window=3600)
    user = await db.scalar(select(User).where(User.email == body.email))
    if user is None:
        return
    token = await _issue_token(db, user, TokenPurpose.RESET_PASSWORD, timedelta(minutes=30))
    mailer.queue_password_reset(db, user, token)
    await db.commit()


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(body: ResetPasswordIn, db: Db, limiter: Limiter, ip: ClientIp) -> None:
    await limiter.hit("redeem", ip, limit=20, window=3600)
    user = await _redeem_token(db, body.token, TokenPurpose.RESET_PASSWORD)
    user.password_hash = await hash_password(body.password)
    # Following the emailed link also proves the address is theirs.
    user.email_verified_at = user.email_verified_at or utcnow()
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    await db.commit()


@router.post("/verify-email", status_code=status.HTTP_204_NO_CONTENT)
async def verify_email(body: TokenIn, db: Db, limiter: Limiter, ip: ClientIp) -> None:
    await limiter.hit("redeem", ip, limit=20, window=3600)
    user = await _redeem_token(db, body.token, TokenPurpose.VERIFY_EMAIL)
    user.email_verified_at = user.email_verified_at or utcnow()
    await db.commit()


@router.post("/resend-verification", status_code=status.HTTP_204_NO_CONTENT)
async def resend_verification(user: CurrentUser, db: Db, limiter: Limiter) -> None:
    if user.email_verified_at is not None:
        return
    await limiter.hit("resend", str(user.id), limit=3, window=3600)
    token = await _issue_token(db, user, TokenPurpose.VERIFY_EMAIL, timedelta(hours=24))
    mailer.queue_verification(db, user, token)
    await db.commit()

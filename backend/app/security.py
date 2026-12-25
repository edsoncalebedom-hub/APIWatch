import hashlib
import secrets

from anyio import CapacityLimiter, to_thread
from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError

_hasher = PasswordHasher()  # Argon2id with the library's recommended parameters.
# Each hash takes ~64 MiB; the cap keeps a login burst from exhausting memory.
_slots = CapacityLimiter(4)
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


async def hash_password(password: str) -> str:
    return await to_thread.run_sync(_hasher.hash, password, limiter=_slots)


async def verify_password(password: str, stored: str | None) -> bool:
    """With no stored hash, does the same work anyway so timing does not reveal accounts."""

    def check() -> bool:
        try:
            return _hasher.verify(stored or _DUMMY_HASH, password) and stored is not None
        except (Argon2Error, InvalidHashError):
            return False

    return await to_thread.run_sync(check, limiter=_slots)


def needs_rehash(stored: str) -> bool:
    return _hasher.check_needs_rehash(stored)


def new_token() -> tuple[str, str]:
    """Returns (token for the client, hash for the database)."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> str:
    # Tokens carry 256 random bits, so a fast unsalted hash is sufficient.
    return hashlib.sha256(token.encode()).hexdigest()

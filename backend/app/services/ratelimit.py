"""Fixed-window rate limiting in Redis, with a per-process fallback."""

import hashlib
import logging
import time

from fastapi import HTTPException, status
from redis.asyncio import Redis
from redis.exceptions import RedisError

log = logging.getLogger(__name__)

# Atomic, so a crash between the two commands cannot leave a counter that never expires.
_HIT = """
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('TTL', KEYS[1])}
"""


class RateLimiter:
    def __init__(self, redis: Redis) -> None:
        self._redis = redis
        self._local: dict[str, tuple[int, float]] = {}

    async def hit(self, scope: str, subject: str, *, limit: int, window: int) -> None:
        """Count one attempt; raises 429 once `limit` is exceeded within `window` seconds."""
        # Hashed so email and IP addresses are not readable in Redis.
        digest = hashlib.sha256(subject.encode()).hexdigest()[:32]
        key = f"rl:{scope}:{digest}"
        try:
            count, ttl = await self._redis.eval(_HIT, 1, key, window)
        except (RedisError, OSError) as exc:
            # Losing Redis must neither lock everyone out nor remove the limits.
            log.warning("Rate limiter using local fallback: %s", type(exc).__name__)
            count, ttl = self._hit_local(key, window)
        if count > limit:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "Too many attempts. Wait a moment and try again.",
                headers={"Retry-After": str(max(int(ttl), 1))},
            )

    def _hit_local(self, key: str, window: int) -> tuple[int, float]:
        now = time.monotonic()
        if len(self._local) > 10_000:
            self._local = {k: v for k, v in self._local.items() if v[1] > now}
        count, expires = self._local.get(key, (0, 0.0))
        if expires <= now:
            count, expires = 0, now + window
        self._local[key] = (count + 1, expires)
        return count + 1, expires - now

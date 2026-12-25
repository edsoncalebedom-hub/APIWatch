"""Performs one HTTP check. Knows nothing about the database."""

import asyncio
import ssl
import time
from dataclasses import dataclass
from datetime import datetime

import httpx

from app.models import utcnow
from app.services.ssrf import PinnedTransport, ResolutionFailed, UnsafeTarget

MAX_REDIRECTS = 5
USER_AGENT = "APIWatch/1.0"


@dataclass(frozen=True, slots=True)
class CheckResult:
    checked_at: datetime
    ok: bool
    status_code: int | None
    latency_ms: int | None
    error: str | None


class Checker:
    def __init__(
        self, transport: httpx.AsyncBaseTransport | None = None, *, allow_private: bool = False
    ):
        self._client = httpx.AsyncClient(
            transport=transport or PinnedTransport(allow_private=allow_private),
            follow_redirects=False,
            trust_env=False,
            # run() enforces the total; this only leaves room to try a second address.
            timeout=httpx.Timeout(None, connect=5),
            headers={"User-Agent": USER_AGENT, "Accept": "*/*"},
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def run(
        self, *, url: str, method: str, timeout_seconds: float, expected_status: int | None
    ) -> CheckResult:
        checked_at = utcnow()
        started = time.perf_counter()
        status: int | None = None
        try:
            # One deadline over DNS, every redirect and the headers. httpx's own
            # timeouts apply per operation, so a slow drip could outlast them.
            async with asyncio.timeout(timeout_seconds):
                status = await self._final_status(url, method)
            latency = round((time.perf_counter() - started) * 1000)
        except TimeoutError:
            return CheckResult(
                checked_at, False, None, None, f"No response within {timeout_seconds:g} seconds"
            )
        except Exception as exc:
            return CheckResult(checked_at, False, None, None, describe_failure(exc))

        if expected_status is None:
            ok, wanted = 200 <= status < 300, "a 2xx status"
        else:
            ok, wanted = status == expected_status, str(expected_status)
        error = None if ok else f"Returned {status}, expected {wanted}"
        return CheckResult(checked_at, ok, status, latency, error)

    async def _final_status(self, url: str, method: str) -> int:
        request = self._client.build_request(method, url)
        for _ in range(MAX_REDIRECTS + 1):
            # Streamed and closed without reading: bodies are never needed, and an
            # endless or compressed-bomb response costs nothing.
            response = await self._client.send(request, stream=True)
            await response.aclose()
            # Monitored sites must not be able to share state through a cookie jar.
            self._client.cookies.clear()
            if response.next_request is None:
                return response.status_code
            request = response.next_request
        raise httpx.TooManyRedirects("redirect limit", request=request)


def describe_failure(exc: Exception) -> str:
    """Turn an exception into a sentence. Internal details never reach users."""
    match exc:
        case UnsafeTarget():
            return str(exc)
        case ResolutionFailed():
            return "The hostname could not be resolved"
        case httpx.TooManyRedirects():
            return f"More than {MAX_REDIRECTS} redirects"
        case httpx.TimeoutException():
            return "The connection timed out"
        case httpx.ConnectError():
            if isinstance(_root_cause(exc), ssl.SSLError):
                return "The TLS certificate could not be verified"
            return "The connection was refused or unreachable"
        case httpx.RemoteProtocolError() | httpx.ReadError():
            return "The server closed the connection without a valid response"
        case httpx.HTTPError() | httpx.InvalidURL():
            return "The request failed"
        case _:
            return "The check could not be completed"


def _root_cause(exc: BaseException) -> BaseException:
    while (cause := exc.__cause__ or exc.__context__) is not None:
        if isinstance(cause, ssl.SSLError):
            return cause
        exc = cause
    return exc

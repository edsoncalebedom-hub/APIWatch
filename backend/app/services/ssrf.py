"""Server-side request forgery protection for user-supplied URLs.

Validation happens at connect time, not only when a monitor is saved: the hostname
is resolved once, every returned address must be public, and the connection is made
to that exact address. A second DNS lookup never happens, so a name that changes its
answer between check and use (DNS rebinding) has nothing to exploit.
"""

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable
from urllib.parse import urlsplit

import httpx

IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address
Resolver = Callable[[str, int], Awaitable[list[str]]]

# Well-known non-HTTP services; a monitor has no reason to send bytes at them.
_BLOCKED_PORTS = frozenset(
    {1433, 1521, 2049, 3306, 3389, 5432, 5900, 6379, 6667, 9042, 11211, 27017}
)
_BLOCKED_SUFFIXES = (
    ".localhost",
    ".local",
    ".internal",
    ".intranet",
    ".lan",
    ".home.arpa",
    ".onion",
)
_NAT64 = (ipaddress.ip_network("64:ff9b::/96"), ipaddress.ip_network("64:ff9b:1::/48"))


class UnsafeTarget(ValueError):
    """The URL may not be requested. The message is safe to show to the user."""


class ResolutionFailed(Exception):
    """The hostname did not resolve."""


def is_public_address(address: IPAddress) -> bool:
    if isinstance(address, ipaddress.IPv6Address):
        # Transition formats can smuggle a private IPv4 address inside a public-looking one.
        if address.ipv4_mapped:
            return is_public_address(address.ipv4_mapped)
        if address.sixtofour or address.teredo or any(address in net for net in _NAT64):
            return False
        if address.is_site_local:
            return False
    return address.is_global and not (
        address.is_multicast or address.is_reserved or address.is_unspecified
    )


def validate_url(url: str, *, allow_private: bool | None = None) -> str:
    """Check everything that can be judged without DNS. Returns the normalised URL."""
    if allow_private is None:
        from app.config import get_settings

        allow_private = get_settings().allow_private_targets
    if any(ord(char) <= 32 or ord(char) == 127 for char in url) or "\\" in url:
        raise UnsafeTarget("Enter a URL without spaces or control characters")
    try:
        parts = urlsplit(url)
        port = parts.port
        parsed = httpx.URL(url)
    except (ValueError, httpx.InvalidURL) as exc:
        raise UnsafeTarget("Enter a valid URL, such as https://api.example.com/health") from exc
    if parts.scheme not in ("http", "https"):
        raise UnsafeTarget("The URL must start with http:// or https://")
    if "@" in parts.netloc:
        raise UnsafeTarget("Remove the username or password from the URL")
    host = (parsed.host or "").rstrip(".").lower()
    if not host:
        raise UnsafeTarget("Enter a valid URL, such as https://api.example.com/health")
    if allow_private:
        return str(parsed.copy_with(fragment=None))

    if port is not None and (port in _BLOCKED_PORTS or (port < 1024 and port not in (80, 443))):
        raise UnsafeTarget(f"Port {port} cannot be monitored")
    try:
        literal: IPAddress | None = ipaddress.ip_address(host)
    except ValueError:
        literal = None
    if literal is not None:
        if not is_public_address(literal):
            raise UnsafeTarget("Private and reserved addresses cannot be monitored")
    elif "." not in host or host.endswith(_BLOCKED_SUFFIXES) or _looks_numeric(host):
        # Dotless names are internal; numeric forms such as 127.1 or 0x7f.1 are
        # accepted as IPv4 by some resolvers but not by the ipaddress module.
        raise UnsafeTarget("Only public hostnames can be monitored")
    return str(parsed.copy_with(fragment=None))


def _looks_numeric(host: str) -> bool:
    last = host.rsplit(".", 1)[-1]
    return last.isdigit() or last.startswith("0x")


async def system_resolver(host: str, port: int) -> list[str]:
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return list(dict.fromkeys(info[4][0] for info in infos))


class PinnedTransport(httpx.AsyncBaseTransport):
    """Resolves, verifies, then connects to the verified address.

    The Host header and TLS server name keep the original hostname, so virtual
    hosting works and certificates are verified against the name the user entered.
    """

    def __init__(
        self,
        *,
        allow_private: bool = False,
        resolver: Resolver = system_resolver,
        inner: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._allow_private = allow_private
        self._resolver = resolver
        # No keep-alive: response times must include connection setup, and pooled
        # connections are keyed by address, which different hostnames can share.
        self._inner = inner or httpx.AsyncHTTPTransport(
            trust_env=False, limits=httpx.Limits(max_keepalive_connections=0)
        )

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        # Runs for every hop, so redirects are held to the same rules.
        validate_url(str(request.url), allow_private=self._allow_private)
        host = request.url.host
        port = request.url.port or (443 if request.url.scheme == "https" else 80)
        addresses = await self._resolve(host, port)
        if not self._allow_private and not all(is_public_address(a) for a in addresses):
            # One private answer among public ones is still a rebinding attempt.
            raise UnsafeTarget("The hostname resolves to a private or reserved address")

        error: httpx.ConnectError | httpx.ConnectTimeout | None = None
        for address in sorted(addresses, key=lambda a: a.version)[:3]:
            pinned = httpx.Request(
                method=request.method,
                url=request.url.copy_with(host=str(address)),
                headers=request.headers,
                stream=request.stream,
                extensions={**request.extensions, "sni_hostname": host},
            )
            try:
                return await self._inner.handle_async_request(pinned)
            except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
                error = exc
        assert error is not None  # noqa: S101 - _resolve never returns an empty list
        raise error

    async def _resolve(self, host: str, port: int) -> list[IPAddress]:
        try:
            return [ipaddress.ip_address(host)]
        except ValueError:
            pass
        try:
            answers = await self._resolver(host, port)
        except (OSError, UnicodeError) as exc:
            raise ResolutionFailed(host) from exc
        if not answers:
            raise ResolutionFailed(host)
        return [ipaddress.ip_address(answer.split("%", 1)[0]) for answer in answers]

    async def aclose(self) -> None:
        await self._inner.aclose()

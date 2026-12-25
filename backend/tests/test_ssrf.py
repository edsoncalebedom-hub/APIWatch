import ssl

import httpx
import pytest

from app.services.checker import Checker
from app.services.ssrf import PinnedTransport, UnsafeTarget, validate_url


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://10.0.0.5/",
        "http://192.168.1.1/",
        "http://172.16.0.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://100.64.0.1/",
        "http://0.0.0.0/",
        "http://224.0.0.1/",
        "http://[::1]/",
        "http://[::]/",
        "http://[fd00::1]/",
        "http://[fe80::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://[64:ff9b::7f00:1]/",
        "http://[2002:7f00:1::]/",
        "http://2130706433/",
        "http://127.1/",
        "http://0x7f.0x1/",
        "http://localhost/",
        "http://localhost./",
        "http://api.localhost/",
        "http://db.internal/",
        "http://metadata.google.internal/",
        "http://intranet/",
        "ftp://example.com/",
        "file:///etc/passwd",
        "gopher://example.com/",
        "http://user:pass@example.com/",
        "http://example.com@127.0.0.1/",
        "http://example.com:6379/",
        "http://example.com:22/",
        "http://example.com\\@127.0.0.1/",
        "http://exa mple.com/",
        "http://example.com/\r\nX-Injected: 1",
        "http://",
        "https://example.com:99999/",
        "not a url",
    ],
)
def test_rejects_unsafe_urls(url: str):
    with pytest.raises(UnsafeTarget):
        validate_url(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com/health?full=1",
        "http://example.com:8080/",
        "https://8.8.8.8/",
        "https://[2606:4700:4700::1111]/",
    ],
)
def test_accepts_public_urls(url: str):
    assert validate_url(url) == url


class Recorder(httpx.AsyncBaseTransport):
    def __init__(self, *responses: httpx.Response) -> None:
        self.responses = list(responses)
        self.requests: list[httpx.Request] = []

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.responses.pop(0) if self.responses else httpx.Response(200)


def resolver(table: dict[str, list[str]]):
    calls: list[str] = []

    async def resolve(host: str, port: int) -> list[str]:
        calls.append(host)
        if host not in table:
            raise OSError("NXDOMAIN")
        return table[host]

    resolve.calls = calls
    return resolve


async def run(transport: PinnedTransport, url: str, **options):
    checker = Checker(transport)
    try:
        return await checker.run(
            url=url, method="GET", expected_status=None, **{"timeout_seconds": 5, **options}
        )
    finally:
        await checker.aclose()


async def test_connects_to_the_verified_address_and_keeps_the_hostname():
    inner, dns = Recorder(), resolver({"api.example.com": ["93.184.216.34"]})
    result = await run(PinnedTransport(resolver=dns, inner=inner), "https://api.example.com/x")
    assert result.ok
    request = inner.requests[0]
    assert request.url.host == "93.184.216.34"
    assert request.headers["host"] == "api.example.com"
    assert request.extensions["sni_hostname"] == "api.example.com"
    # A single lookup leaves no window for a rebinding answer.
    assert dns.calls == ["api.example.com"]


@pytest.mark.parametrize(
    "answers",
    [["127.0.0.1"], ["93.184.216.34", "10.0.0.1"], ["::1"], ["fe80::1%eth0"], ["::ffff:10.0.0.1"]],
)
async def test_refuses_names_that_resolve_to_private_addresses(answers):
    inner = Recorder()
    dns = resolver({"rebind.example.com": answers})
    result = await run(PinnedTransport(resolver=dns, inner=inner), "http://rebind.example.com/")
    assert not result.ok
    assert "private or reserved" in result.error
    assert inner.requests == []


@pytest.mark.parametrize(
    "location",
    [
        "http://169.254.169.254/",
        "http://sneaky.example.com/",
        "file:///etc/passwd",
        "http://localhost/",
    ],
)
async def test_validates_every_redirect(location):
    inner = Recorder(httpx.Response(302, headers={"location": location}))
    dns = resolver({"ok.example.com": ["93.184.216.34"], "sneaky.example.com": ["192.168.0.1"]})
    result = await run(PinnedTransport(resolver=dns, inner=inner), "http://ok.example.com/")
    assert not result.ok
    assert len(inner.requests) == 1


async def test_follows_safe_redirects_and_stops_loops():
    dns = resolver({"a.example.com": ["93.184.216.34"], "b.example.com": ["93.184.216.35"]})
    hop = httpx.Response(301, headers={"location": "http://b.example.com/"})
    inner = Recorder(hop)
    assert (await run(PinnedTransport(resolver=dns, inner=inner), "http://a.example.com/")).ok
    assert [r.url.host for r in inner.requests] == ["93.184.216.34", "93.184.216.35"]

    loop = Recorder(
        *(httpx.Response(302, headers={"location": "http://a.example.com/"}) for _ in range(20))
    )
    result = await run(PinnedTransport(resolver=dns, inner=loop), "http://a.example.com/")
    assert result.error == "More than 5 redirects"
    assert len(loop.requests) == 6


async def test_real_sockets_deadline_and_error_wording():
    """Exercises the real transport against local servers, with private targets allowed."""
    import asyncio

    async def drip(reader, writer):
        writer.write(b"HTTP/1.1 200 OK\r\n")
        try:
            while True:
                writer.write(b"X-Slow: 1\r\n")
                await writer.drain()
                await asyncio.sleep(0.05)
        except ConnectionError:
            pass
        finally:
            writer.close()

    server = await asyncio.start_server(drip, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    try:
        slow = await run(
            PinnedTransport(allow_private=True), f"http://127.0.0.1:{port}/", timeout_seconds=0.4
        )
        assert slow.error == "No response within 0.4 seconds"
        plain = await run(PinnedTransport(allow_private=True), f"https://127.0.0.1:{port}/")
        assert plain.error in {
            "The TLS certificate could not be verified",
            "The connection was refused or unreachable",
        }
    finally:
        server.close()
    refused = await run(PinnedTransport(allow_private=True), f"http://127.0.0.1:{port}/")
    assert refused.error == "The connection was refused or unreachable"


def test_tls_verification_is_on():
    transport = PinnedTransport()
    context = transport._inner._pool._ssl_context
    assert context.verify_mode is ssl.CERT_REQUIRED
    assert context.check_hostname

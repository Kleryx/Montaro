"""Storage (mocked S3), audit IP prefixes, visibility default and the HTTP client factory."""

from typing import Any

import pytest
from montaro_api.core.audit import ip_prefix
from montaro_api.core.errors import AppError
from montaro_api.core.http import USER_AGENT, http_client
from montaro_api.core.storage import storage
from montaro_api.core.visibility import DEFAULT_VISIBILITY, Visibility


async def test_storage_round_trip(s3: Any) -> None:
    media = storage("media")
    await media.put("photos/a.jpg", b"jpeg-bytes", "image/jpeg")
    assert await media.get("photos/a.jpg") == b"jpeg-bytes"
    assert "photos/a.jpg" in await media.presign_get("photos/a.jpg")
    assert "photos/b.jpg" in await media.presign_put("photos/b.jpg", "image/jpeg")
    await media.delete("photos/a.jpg")
    with pytest.raises(AppError) as exc:
        await media.get("photos/a.jpg")
    assert exc.value.code == "not_found"


async def test_storage_not_configured_is_explicit() -> None:
    with pytest.raises(AppError) as exc:
        await storage("data").put("x", b"1")
    assert exc.value.code == "provider_not_configured"


@pytest.mark.parametrize(
    ("ip", "prefix"),
    [
        ("192.168.10.77", "192.168.10.0/24"),
        ("2a02:2f0e:1234:5678::1", "2a02:2f0e:1234::/48"),
        ("not-an-ip", None),
        (None, None),
    ],
)
def test_ip_prefix(ip: str | None, prefix: str | None) -> None:
    assert ip_prefix(ip) == prefix


def test_visibility_default_private() -> None:
    assert DEFAULT_VISIBILITY is Visibility.PRIVATE


async def test_http_client_defaults() -> None:
    async with http_client() as client:
        assert client.headers["User-Agent"] == USER_AGENT
        assert client.timeout.connect == 10.0

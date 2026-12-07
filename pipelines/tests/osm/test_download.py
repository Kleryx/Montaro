"""OSM extract download: full download, resume, MD5 check, cache and S3."""

import hashlib
import json
from collections.abc import Iterator
from datetime import date
from pathlib import Path
from typing import Any

import boto3
import httpx
import pytest
import respx
from montaro_pipelines.cli import app
from montaro_pipelines.common.http import USER_AGENT, make_client
from montaro_pipelines.osm.download import (
    DEFAULT_URL,
    ChecksumMismatchError,
    SourceNotFoundError,
    SourceUnreachableError,
    download,
)
from moto import mock_aws
from typer.testing import CliRunner

CONTENT = b"PBF-" + bytes(range(256)) * 40
MD5 = hashlib.md5(CONTENT, usedforsecurity=False).hexdigest()
LAST_MODIFIED = "Sat, 05 Dec 2026 21:22:03 GMT"
TODAY = date(2026, 12, 6)


def no_sleep(_: float) -> None:
    return None


@pytest.fixture
def http() -> Iterator[httpx.Client]:
    with make_client() as client:
        yield client


@pytest.fixture
def s3() -> Iterator[Any]:
    with mock_aws():
        client = boto3.client("s3", region_name="us-east-1")
        client.create_bucket(Bucket="montaro-data")
        yield client


def mock_md5(router: respx.MockRouter, md5: str = MD5) -> respx.Route:
    return router.get(f"{DEFAULT_URL}.md5").respond(text=f"{md5}  romania-latest.osm.pbf\n")


@respx.mock
def test_full_download_with_metadata(http: httpx.Client, tmp_path: Path) -> None:
    mock_md5(respx.mock)
    pbf = respx.get(DEFAULT_URL).respond(content=CONTENT, headers={"Last-Modified": LAST_MODIFIED})
    result = download(dest=tmp_path, http=http, sleep=no_sleep, today=TODAY)
    assert result.source == "geofabrik"
    assert result.path == tmp_path / "romania-2026-12-05.osm.pbf"
    assert result.path.read_bytes() == CONTENT
    meta = json.loads((tmp_path / "romania-2026-12-05.json").read_text())
    assert meta == {
        "url": DEFAULT_URL,
        "md5": MD5,
        "last_modified": "2026-12-05T21:22:03+00:00",
        "size_bytes": len(CONTENT),
        "fetched_on": "2026-12-06",
    }
    assert pbf.calls.last.request.headers["User-Agent"] == USER_AGENT
    assert not list(tmp_path.glob("*.part"))


@respx.mock
def test_resumes_partial_download_with_range(http: httpx.Client, tmp_path: Path) -> None:
    half = len(CONTENT) // 2
    (tmp_path / "romania.osm.pbf.part").write_bytes(CONTENT[:half])
    mock_md5(respx.mock)
    route = respx.get(DEFAULT_URL).respond(
        status_code=206, content=CONTENT[half:], headers={"Last-Modified": LAST_MODIFIED}
    )
    result = download(dest=tmp_path, http=http, sleep=no_sleep, today=TODAY)
    assert route.calls.last.request.headers["Range"] == f"bytes={half}-"
    assert result.path.read_bytes() == CONTENT


@respx.mock
def test_retries_after_network_error(http: httpx.Client, tmp_path: Path) -> None:
    mock_md5(respx.mock)
    respx.get(DEFAULT_URL).mock(
        side_effect=[
            httpx.ReadError("connection reset"),
            httpx.Response(200, content=CONTENT, headers={"Last-Modified": LAST_MODIFIED}),
        ]
    )
    waits: list[float] = []
    result = download(dest=tmp_path, http=http, sleep=waits.append, today=TODAY)
    assert waits == [5]
    assert result.md5 == MD5


@respx.mock
def test_wrong_md5_leaves_no_partial_file(http: httpx.Client, tmp_path: Path) -> None:
    mock_md5(respx.mock, md5="0" * 32)
    respx.get(DEFAULT_URL).respond(content=CONTENT, headers={"Last-Modified": LAST_MODIFIED})
    with pytest.raises(ChecksumMismatchError) as exc:
        download(dest=tmp_path, http=http, sleep=no_sleep, today=TODAY)
    assert exc.value.exit_code == 2
    assert list(tmp_path.iterdir()) == []


@respx.mock
def test_not_found_and_unreachable(http: httpx.Client, tmp_path: Path) -> None:
    respx.get(f"{DEFAULT_URL}.md5").respond(status_code=404)
    with pytest.raises(SourceNotFoundError) as missing:
        download(dest=tmp_path, http=http, sleep=no_sleep, today=TODAY)
    assert missing.value.exit_code == 3

    respx.get(f"{DEFAULT_URL}.md5").mock(side_effect=httpx.ConnectError("no route"))
    waits: list[float] = []
    with pytest.raises(SourceUnreachableError) as down:
        download(dest=tmp_path, http=http, sleep=waits.append, today=TODAY)
    assert down.value.exit_code == 4
    assert waits == [5, 25, 125]


@respx.mock
def test_second_call_same_day_makes_no_request(http: httpx.Client, tmp_path: Path) -> None:
    md5_route = mock_md5(respx.mock)
    pbf_route = respx.get(DEFAULT_URL).respond(
        content=CONTENT, headers={"Last-Modified": LAST_MODIFIED}
    )
    download(dest=tmp_path, http=http, sleep=no_sleep, today=TODAY)
    calls = (md5_route.call_count, pbf_route.call_count)
    again = download(dest=tmp_path, http=http, sleep=no_sleep, today=TODAY)
    assert again.source == "local"
    assert (md5_route.call_count, pbf_route.call_count) == calls


@respx.mock
def test_uploads_to_s3_and_reuses_it(http: httpx.Client, s3: Any, tmp_path: Path) -> None:
    md5_route = mock_md5(respx.mock)
    pbf_route = respx.get(DEFAULT_URL).respond(
        content=CONTENT, headers={"Last-Modified": LAST_MODIFIED}
    )
    download(dest=tmp_path / "a", http=http, s3_client=s3, sleep=no_sleep, today=TODAY)
    keys = sorted(o["Key"] for o in s3.list_objects_v2(Bucket="montaro-data")["Contents"])
    assert keys == ["osm/romania-2026-12-05.json", "osm/romania-2026-12-05.osm.pbf"]
    head = s3.head_object(Bucket="montaro-data", Key="osm/romania-2026-12-05.osm.pbf")
    assert head["Metadata"] == {"md5": MD5}

    # Another machine, same day: everything comes from S3, nothing from Geofabrik.
    calls = (md5_route.call_count, pbf_route.call_count)
    other = download(dest=tmp_path / "b", http=http, s3_client=s3, sleep=no_sleep, today=TODAY)
    assert other.source == "s3"
    assert other.path.read_bytes() == CONTENT
    assert (md5_route.call_count, pbf_route.call_count) == calls

    # A later day: only the .md5 is fetched; the identical file still comes from S3.
    later = download(
        dest=tmp_path / "c", http=http, s3_client=s3, sleep=no_sleep, today=date(2026, 12, 7)
    )
    assert later.source == "s3"
    assert md5_route.call_count == calls[0] + 1
    assert pbf_route.call_count == calls[1]


@respx.mock
def test_cli_exit_code_on_md5_mismatch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    for var in ("S3_ENDPOINT", "S3_ACCESS_KEY", "S3_SECRET_KEY"):
        monkeypatch.delenv(var, raising=False)
    mock_md5(respx.mock, md5="f" * 32)
    respx.get(DEFAULT_URL).respond(content=CONTENT, headers={"Last-Modified": LAST_MODIFIED})
    result = CliRunner().invoke(app, ["osm", "download", "--dest", str(tmp_path)])
    assert result.exit_code == 2
    assert list(tmp_path.iterdir()) == []

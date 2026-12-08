"""Antetele de cache pentru tile-uri (issue #224): infra/caddy/tiles.caddy.

Testele statice rulează mereu. Testul cu Caddy pornește configurația reală în fața unui server
simulat de tile-uri și verifică antetele; are nevoie de binarul `caddy` (în CI îl instalează
workflow-ul `perf.yml`), altfel e sărit.
"""

import http.server
import os
import re
import shutil
import socket
import subprocess  # noqa: S404
import threading
import time
import urllib.request
from collections.abc import Iterator
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CADDY_DIR = ROOT / "infra" / "caddy"
TILES = CADDY_DIR / "tiles.caddy"
CADDYFILE = CADDY_DIR / "Caddyfile"
COMPOSE = ROOT / "infra" / "prod" / "docker-compose.prod.yml"
CADDY = os.environ.get("CADDY_BIN") or shutil.which("caddy")

VERSIONED = "public, max-age=604800, immutable"
UNVERSIONED = "public, max-age=300"

needs_caddy = pytest.mark.skipif(CADDY is None, reason="caddy lipsește")


def _site_block(text: str, site: str) -> str:
    """The body of the site block that starts with `site`, braces balanced."""
    start = text.index(site + " {")
    depth = 0
    for index in range(start + len(site), len(text)):
        if text[index] == "{":
            depth += 1
        elif text[index] == "}":
            depth -= 1
            if depth == 0:
                return text[start : index + 1]
    raise AssertionError(f"blocul {site} nu se închide")


def test_tiles_snippet_sets_both_policies() -> None:
    text = TILES.read_text()
    assert re.search(r"@tile_cu_versiune\s+query\s+v=\*", text)
    assert re.search(r"@tile_fara_versiune\s+not\s+query\s+v=\*", text)
    assert f'Cache-Control "{VERSIONED}"' in text
    assert f'Cache-Control "{UNVERSIONED}"' in text
    # Without `defer`, Martin's own Cache-Control would win.
    assert len(re.findall(r"^\s*defer$", text, flags=re.MULTILINE)) == 2


def test_caddyfile_imports_snippet_only_for_tiles() -> None:
    text = CADDYFILE.read_text()
    assert "import tiles.caddy" in _site_block(text, "{$TILES_DOMAIN}")
    assert text.count("import tiles.caddy") == 1


def test_compose_mounts_snippet_next_to_caddyfile() -> None:
    assert "../caddy/tiles.caddy:/etc/caddy/tiles.caddy:ro" in COMPOSE.read_text()


class _Martin(http.server.BaseHTTPRequestHandler):
    """Answers like Martin: a tile with its own, short Cache-Control."""

    def do_GET(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "application/x-protobuf")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(b"tile")

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


@pytest.fixture
def caddy_url(tmp_path: Path) -> Iterator[str]:
    upstream = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Martin)
    threading.Thread(target=upstream.serve_forever, daemon=True).start()
    port = _free_port()
    shutil.copy(TILES, tmp_path / "tiles.caddy")
    config = tmp_path / "Caddyfile"
    config.write_text(
        "{\n\tadmin off\n\tauto_https off\n}\n"
        f"http://127.0.0.1:{port} {{\n"
        "\timport tiles.caddy\n"
        f"\treverse_proxy 127.0.0.1:{upstream.server_address[1]}\n"
        "}\n"
    )
    assert CADDY is not None
    process = subprocess.Popen(  # noqa: S603
        [CADDY, "run", "--config", str(config), "--adapter", "caddyfile"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    url = f"http://127.0.0.1:{port}"
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(url + "/basemap/0/0/0", timeout=1)  # noqa: S310
                break
            except OSError:
                if process.poll() is not None:
                    stderr = process.stderr.read().decode() if process.stderr else ""
                    raise AssertionError(f"caddy s-a oprit: {stderr}") from None
                time.sleep(0.1)
        yield url
    finally:
        process.terminate()
        process.wait(timeout=10)
        upstream.shutdown()


def _cache_control(url: str) -> str | None:
    with urllib.request.urlopen(url, timeout=5) as response:  # noqa: S310
        return response.headers.get("Cache-Control")


@needs_caddy
def test_versioned_tiles_are_immutable_for_a_week(caddy_url: str) -> None:
    assert _cache_control(caddy_url + "/basemap/10/570/360?v=2026-12-01T00:00:00Z") == VERSIONED


@needs_caddy
def test_unversioned_tiles_are_cached_five_minutes(caddy_url: str) -> None:
    assert _cache_control(caddy_url + "/basemap/10/570/360") == UNVERSIONED
    assert _cache_control(caddy_url + "/basemap") == UNVERSIONED
    assert _cache_control(caddy_url + "/basemap/10/570/360?x=1") == UNVERSIONED

"""infra/martin/config.yaml is valid and has the sections Montaro relies on."""

from pathlib import Path
from typing import Any

import pytest
import yaml

CONFIG = Path(__file__).resolve().parents[5] / "infra" / "martin" / "config.yaml"


@pytest.fixture(scope="module")
def config() -> dict[str, Any]:
    data = yaml.safe_load(CONFIG.read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    return data


def test_asculta_pe_portul_intern(config: dict[str, Any]) -> None:
    assert config["listen_addresses"] == "0.0.0.0:3000"


def test_cache(config: dict[str, Any]) -> None:
    assert config["cache_size_mb"] == 512


def test_cors_pentru_web(config: dict[str, Any]) -> None:
    origins = config["cors"]["origin"]
    assert "http://localhost:3000" in origins
    assert "*" not in origins


def test_pmtiles_din_directorul_de_tile_uri(config: dict[str, Any]) -> None:
    assert config["pmtiles"]["paths"] == ["/data/tiles"]


def test_fara_postgres(config: dict[str, Any]) -> None:
    # ADR 0002: datele sunt în MongoDB, pe care Martin nu îl citește.
    assert "postgres" not in config
    assert "postgres" not in CONFIG.read_text(encoding="utf-8").replace("PostgreSQL", "")


def test_sprite_montaro_din_directorul_svg(config: dict[str, Any]) -> None:
    assert config["sprites"]["sources"] == {"montaro": "/sprites/svg"}


def test_fonturi_din_directorul_de_fonturi(config: dict[str, Any]) -> None:
    assert config["fonts"] == ["/fonts"]


def test_directoarele_sunt_montate_in_compose() -> None:
    compose = (CONFIG.parents[2] / "docker-compose.yml").read_text(encoding="utf-8")
    assert "./packages/map-style/sprites:/sprites:ro" in compose
    assert "./packages/map-style/fonts:/fonts:ro" in compose


def test_fonturile_sunt_noto_sans_cu_licenta_ofl() -> None:
    fonts = CONFIG.parents[2] / "packages" / "map-style" / "fonts"
    assert {p.name for p in fonts.glob("*.ttf")} == {
        "NotoSans-Regular.ttf",
        "NotoSans-Bold.ttf",
        "NotoSans-Italic.ttf",
    }
    assert "SIL Open Font License" in (fonts / "OFL.txt").read_text(encoding="utf-8")

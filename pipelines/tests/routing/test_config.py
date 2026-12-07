"""infra/graphhopper/config.yml: profiles, encoded values, elevation (issue #107)."""

from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[3]
CONFIG_PATH = ROOT / "infra" / "graphhopper" / "config.yml"

REQUIRED_ENCODED_VALUES = {
    "foot_access", "foot_average_speed", "foot_priority", "foot_network",
    "hike_rating",
    "bike_access", "bike_average_speed", "bike_priority", "bike_network",
    "mtb_rating",
    "road_class", "road_environment", "surface", "track_type", "average_slope", "max_slope",
}  # fmt: skip


@pytest.fixture(scope="module")
def config() -> dict[str, Any]:
    data = yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))
    graphhopper: dict[str, Any] = data["graphhopper"]
    return graphhopper


def test_importul_si_graful(config: dict[str, Any]) -> None:
    assert config["datareader.file"] == "/data/romania.osm.pbf"
    assert config["graph.location"] == "/data/graph-cache"


def test_valorile_codate_cerute(config: dict[str, Any]) -> None:
    declared = {v.strip() for v in str(config["graph.encoded_values"]).split(",")}
    assert REQUIRED_ENCODED_VALUES <= declared


def test_cele_patru_profiluri(config: dict[str, Any]) -> None:
    profiles = {p["name"]: p for p in config["profiles"]}
    assert set(profiles) == {"hike", "run", "mtb", "bike"}
    assert profiles["hike"]["custom_model_files"][0] == "hike.json"
    assert profiles["run"]["custom_model_files"] == profiles["hike"]["custom_model_files"]
    assert profiles["mtb"]["custom_model_files"][0] == "mtb.json"
    assert profiles["bike"]["custom_model_files"][0] == "bike.json"


def test_lm_pentru_toate_profilurile(config: dict[str, Any]) -> None:
    assert {p["profile"] for p in config["profiles_lm"]} == {p["name"] for p in config["profiles"]}
    assert not config.get("profiles_ch")


def test_altitudine_skadi(config: dict[str, Any]) -> None:
    assert config["graph.elevation.provider"] == "skadi"
    assert config["graph.elevation.cache_dir"] == "/data/elevation"
    assert config["graph.elevation.interpolate"] == "bilinear"
    assert config["graph.elevation.long_edge_sampling_distance"] == 30


def test_fara_descarcare_automata_de_relief(config: dict[str, Any]) -> None:
    base_url = str(config["graph.elevation.base_url"])
    assert base_url.startswith("http://127.0.0.1:")  # never the public mirror


def test_portul_serverului() -> None:
    data = yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))
    assert data["server"]["application_connectors"][0]["port"] == 8989

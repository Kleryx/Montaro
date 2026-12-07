"""Extracția relațiilor de traseu și a potecilor din PBF/OSM XML (issue #69)."""

from pathlib import Path

import pytest
from montaro_pipelines.osm.extract import WAY_TAGS, extract
from montaro_pipelines.osm.model import ExtractResult, Member

FIXTURE = Path(__file__).parents[1] / "fixtures/osm/extract/routes.osm"


@pytest.fixture(scope="module")
def result() -> ExtractResult:
    return extract(FIXTURE)


def by_id(result: ExtractResult) -> dict[int, object]:
    return {r.id: r for r in result.relations}


def test_pastreaza_doar_tipurile_de_route_din_lista(result: ExtractResult) -> None:
    ids = {r.id for r in result.relations}
    assert 11 not in ids  # route=bus
    assert 30 not in ids  # type=boundary, nu e rută
    assert ids == {10, 12, 20, 21}


def test_copilul_unei_superrute_fara_type_este_extras(result: ExtractResult) -> None:
    child = next(r for r in result.relations if r.id == 21)
    assert child.tags == {"route": "foot"}
    assert child.members == [Member("w", 102, "")]


def test_superruta_pastreaza_toti_membrii(result: ExtractResult) -> None:
    superroute = next(r for r in result.relations if r.id == 20)
    assert [(m.type, m.ref) for m in superroute.members] == [("r", 10), ("r", 11), ("r", 21)]
    assert superroute.tags["type"] == "superroute"


def test_metadate_si_membri_ai_unei_relatii(result: ExtractResult) -> None:
    relation = next(r for r in result.relations if r.id == 10)
    assert relation.version == 3
    assert relation.timestamp is not None
    assert relation.timestamp.year == 2026
    assert relation.tags["osmc:symbol"] == "red:white:red_stripe"
    assert relation.members[1] == Member("w", 101, "alternative")
    assert relation.members[3] == Member("n", 1, "guidepost")


def test_potecile_au_coordonate_corecte(result: ExtractResult) -> None:
    way = result.ways[100]
    assert way.node_ids == [1, 2, 3]
    assert way.coords == [(25.0, 45.0), (25.001, 45.001), (25.002, 45.002)]


def test_potecile_pastreaza_doar_etichetele_permise(result: ExtractResult) -> None:
    assert result.ways[100].tags == {
        "highway": "path",
        "sac_scale": "mountain_hiking",
        "name": "Poteca Omu",
        "surface": "rock",
    }
    for way in result.ways.values():
        assert set(way.tags) <= WAY_TAGS


def test_poteci_neutilizate_nu_sunt_extrase_decat_daca_sunt_membre(result: ExtractResult) -> None:
    # 102 e membră doar a rutei bus (ignorată) și a copilului 21 (păstrat).
    assert set(result.ways) == {100, 101, 102}


def test_poteca_lipsa_apare_in_missing_way_ids(result: ExtractResult) -> None:
    relation = next(r for r in result.relations if r.id == 10)
    assert relation.missing_way_ids == [999]
    assert next(r for r in result.relations if r.id == 12).missing_way_ids == []


def test_statistici(result: ExtractResult) -> None:
    assert result.stats.relations_by_route == {"hiking": 2, "mtb": 1, "foot": 1}
    assert result.stats.ways == 3
    assert result.stats.missing_ways == 1


def test_fisier_fara_rute(tmp_path: Path) -> None:
    empty = tmp_path / "gol.osm"
    empty.write_text('<?xml version="1.0"?><osm version="0.6"></osm>', encoding="utf-8")
    result = extract(empty)
    assert result.relations == []
    assert result.ways == {}
    assert result.stats.ways == 0

"""Extracția punctelor de interes din OSM XML (issue #102)."""

from pathlib import Path

import pytest
from montaro_pipelines.osm.pois import PRESERVED_TAGS, Poi, extract_pois, parse_ele
from shapely.geometry import Point, Polygon

FIXTURE = Path(__file__).parents[1] / "fixtures/osm/pois/pois.osm"

# nod din fixture -> categoria așteptată (un rând din tabel = cel puțin un caz)
EXPECTED = {
    1: "peak",
    2: "saddle",
    3: "saddle",
    4: "alpine_hut",
    5: "wilderness_hut",
    6: "shelter",
    7: "shelter",
    9: "shelter",
    10: "camp_site",
    11: "spring",
    12: "drinking_water",
    13: "viewpoint",
    14: "waterfall",
    15: "cave_entrance",
    16: "lake",
    17: "lake",
    19: "parking",
    20: "train_station",
    21: "train_station",
    22: "bus_stop",
    23: "bus_stop",
    24: "mountain_rescue",
    25: "picnic_site",
    26: "information",
    27: "information",
    28: "guidepost",
    30: "place",
    31: "place",
    32: "place",
    33: "place",
    35: "climbing_crag",
    36: "climbing_crag",
    37: "climbing_crag",
    38: "peak",
    39: "spring",
    40: "alpine_hut",
}
ALL_CATEGORIES = {
    "peak", "saddle", "alpine_hut", "wilderness_hut", "shelter", "camp_site", "spring",
    "drinking_water", "viewpoint", "waterfall", "cave_entrance", "lake", "parking",
    "train_station", "bus_stop", "mountain_rescue", "picnic_site", "information",
    "guidepost", "place", "climbing_crag",
}  # fmt: skip


@pytest.fixture(scope="module")
def pois() -> dict[tuple[str, int], Poi]:
    return {(p.osm_type, p.osm_id): p for p in extract_pois(FIXTURE)}


def test_fiecare_categorie_din_tabel_are_un_caz(pois: dict[tuple[str, int], Poi]) -> None:
    assert set(EXPECTED.values()) == ALL_CATEGORIES
    for node_id, category in EXPECTED.items():
        assert pois[("n", node_id)].category == category, node_id


def test_obiectele_care_nu_se_potrivesc_nu_sunt_extrase(
    pois: dict[tuple[str, int], Poi],
) -> None:
    # 8: adăpost de autobuz, 18: lac fără nume, 29: birou de informare, 34: place=locality
    for node_id in (8, 18, 29, 34):
        assert ("n", node_id) not in pois


def test_adapostul_de_autobuz_nu_este_shelter(pois: dict[tuple[str, int], Poi]) -> None:
    assert all(p.category != "shelter" for p in pois.values() if p.osm_id in (8, 23))
    assert pois[("n", 23)].category == "bus_stop"


def test_prima_categorie_din_tabel_castiga(pois: dict[tuple[str, int], Poi]) -> None:
    assert pois[("n", 38)].category == "peak"  # peak + viewpoint
    assert pois[("n", 39)].category == "spring"  # spring + drinking_water


def test_numele_lipsa_ramane_none(pois: dict[tuple[str, int], Poi]) -> None:
    assert pois[("n", 1)].name == "Vf. Omu"
    assert pois[("n", 5)].name is None
    assert pois[("n", 57)].ele_m is None


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2505", 2505),
        ("2505 m", 2505),
        ("2505,5", 2506),
        ("2505.4", 2505),
        ("2.505", 2505),
        ("abc", None),
        ("9000", None),
        ("-600", None),
        ("-12", -12),
        ("", None),
        (None, None),
    ],
)
def test_parse_ele(value: str | None, expected: int | None) -> None:
    assert parse_ele(value) == expected


def test_ele_din_fixture(pois: dict[tuple[str, int], Poi]) -> None:
    got = {i: pois[("n", i)].ele_m for i in (1, 50, 51, 52, 53, 54, 55, 56, 57)}
    assert got == {
        1: 2505, 50: 2505, 51: 2506, 52: 2505, 53: None, 54: None, 55: 2505, 56: None, 57: None,
    }  # fmt: skip


def test_etichetele_pastrate_sunt_exact_cele_din_lista(
    pois: dict[tuple[str, int], Poi],
) -> None:
    assert set(pois[("n", 40)].tags) == set(PRESERVED_TAGS)
    assert len(PRESERVED_TAGS) == 18
    assert pois[("n", 40)].tags["name:hu"] == "Hu"
    assert pois[("n", 1)].tags == {}


def test_cabana_desenata_ca_suprafata_are_punctul_in_contur(
    pois: dict[tuple[str, int], Poi],
) -> None:
    hut = pois[("w", 200)]
    assert hut.category == "alpine_hut"
    assert hut.name == "Cabana suprafață"
    square = Polygon([(25.1, 45.1), (25.101, 45.1), (25.101, 45.101), (25.1, 45.101)])
    assert square.contains(Point(hut.lon, hut.lat))


def test_multipolygon_concav_are_punctul_pe_suprafata(
    pois: dict[tuple[str, int], Poi],
) -> None:
    refuge = pois[("r", 300)]
    assert refuge.category == "wilderness_hut"
    u = Polygon(
        [(25.2 + x * 0.001, 45.2 + y * 0.001)
         for x, y in [(0, 0), (3, 0), (3, 3), (2, 3), (2, 1), (1, 1), (1, 3), (0, 3)]]
    )  # fmt: skip
    assert not u.contains(u.centroid)  # centroidul ar cădea în gol
    assert u.contains(Point(refuge.lon, refuge.lat))


def test_ordinea_este_deterministica() -> None:
    result = extract_pois(FIXTURE)
    order = {"n": 0, "w": 1, "r": 2}
    assert result == sorted(result, key=lambda p: (order[p.osm_type], p.osm_id))

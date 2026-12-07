"""Asamblarea geometriei traseelor din potecile relației (issue #101)."""

from pathlib import Path

import pytest
from montaro_pipelines.osm.assemble import (
    AssembledRoute,
    AssembleError,
    AssemblyWarning,
    Gap,
    WayUse,
    assemble,
)
from montaro_pipelines.osm.extract import extract
from pyproj import Geod

FIXTURES = Path(__file__).parents[1] / "fixtures/osm/assemble"


def run(name: str) -> AssembledRoute:
    result = extract(FIXTURES / f"{name}.osm")
    return assemble(result.relations[0], result.ways)


def codes(route: AssembledRoute) -> list[str]:
    return [w.code for w in route.warnings]


def test_relatie_ordonata_da_o_singura_portiune_fara_avertismente() -> None:
    route = run("ordered")
    assert len(route.parts) == 1
    assert route.warnings == []
    assert route.gaps == []
    assert route.alternatives == []
    assert [w.way_id for w in route.way_sequence] == [10, 11, 12]
    assert not any(w.reversed for w in route.way_sequence)
    assert len(route.parts[0]) == 7  # nodurile comune nu se repetă
    assert route.length_m == round(
        Geod(ellps="WGS84").line_length(
            [c[0] for c in route.parts[0]], [c[1] for c in route.parts[0]]
        )
    )


def test_membri_amestecati_dau_o_portiune_si_member_order_fixed() -> None:
    route = run("mixed_order")
    assert len(route.parts) == 1
    assert route.gaps == []
    assert codes(route) == ["member_order_fixed"]
    assert route.way_sequence == [
        WayUse(10, False, ""),
        WayUse(11, True, ""),  # stocată invers în OSM, se inversează
        WayUse(12, False, ""),
    ]
    assert route.parts[0] == [(25.0, 45.0 + 0.001 * k) for k in range(7)]


def test_golul_de_340_m_nu_se_completeaza() -> None:
    route = run("gap")
    assert len(route.parts) == 2
    assert route.gaps == [Gap(0, 340)]
    assert route.warnings == []
    assert [len(p) for p in route.parts] == [3, 2]  # niciun punct inventat între ele


def test_ramificatia_da_branch_si_alege_cea_mai_devreme_dupa_membri() -> None:
    first = run("branch")
    second = run("branch")
    assert first == second  # determinist
    branch = [w for w in first.warnings if w.code == "branch"]
    assert len(branch) == 1
    assert branch[0].details["way_ids"] == [11, 12]
    assert branch[0].details["chosen"] == 11
    assert [w.way_id for w in first.way_sequence][:2] == [10, 11]


def test_rolul_alternative_nu_intra_in_lungime() -> None:
    route = run("alternative")
    assert [w.way_id for w in route.way_sequence] == [10, 11]
    assert len(route.alternatives) == 2  # alternative + excursion
    assert route.warnings == []
    only_main = Geod(ellps="WGS84").line_length(
        [c[0] for c in route.parts[0]], [c[1] for c in route.parts[0]]
    )
    assert route.length_m == round(only_main)


def test_bucla_se_inchide_corect() -> None:
    route = run("loop")
    assert len(route.parts) == 1
    assert route.warnings == []
    part = route.parts[0]
    assert part[0] == part[-1]
    assert len(part) == 5
    assert [w.reversed for w in route.way_sequence] == [False, False, False]
    assert 700 < route.length_m < 800  # ~157 m + 222 m + 157 m + 222 m


def test_roluri_necunoscute_se_ignora_cu_avertisment() -> None:
    route = run("ignored_role")
    assert route.warnings == [
        AssemblyWarning("ignored_role", {"type": "n", "ref": 1, "role": "guidepost"}),
        AssemblyWarning("ignored_role", {"type": "w", "ref": 12, "role": "stop"}),
    ]
    assert [w.way_id for w in route.way_sequence] == [10, 11]


def test_fara_geometrie_ridica_empty_geometry() -> None:
    result = extract(FIXTURES / "empty.osm")
    with pytest.raises(AssembleError) as error:
        assemble(result.relations[0], result.ways)
    assert error.value.code == "empty_geometry"
    assert error.value.relation_id == 1

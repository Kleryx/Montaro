"""Direcția traseelor (issue #127)."""

import pytest
from montaro_pipelines.osm.assemble import AssembledRoute, Gap, WayUse
from montaro_pipelines.osm.direction import (
    DirectionResult,
    apply_direction,
    decide_direction,
    normalize,
)
from montaro_pipelines.osm.pois import Poi

LON = 25.0
LAT = 45.0
STEP = 0.001  # ~111 m pe latitudine


def route(parts: list[list[tuple[float, float]]] | None = None) -> AssembledRoute:
    """Drum drept spre nord, ~4,4 km: capătul de start la LAT, finalul la LAT + 0,04."""
    parts = parts or [[(LON, LAT + STEP * k) for k in range(41)]]
    return AssembledRoute(
        parts=parts,
        alternatives=[[(26.0, 46.0), (26.0, 46.1)]],
        gaps=[],
        way_sequence=[WayUse(1, False, "")],
        warnings=[],
        length_m=4400,
    )


def poi(name: str, lat: float, category: str = "peak", **tags: str) -> Poi:
    return Poi("n", 1, category, name, None, dict(tags), LON, lat)


START = LAT
END = LAT + 0.04


def HUT(**kw: str) -> Poi:  # noqa: N802
    return poi("Cabana Exemplu", START, "alpine_hut", **kw)


def PEAK(**kw: str) -> Poi:  # noqa: N802
    return poi("Vârful Exemplu", END, "peak", **kw)


INVERTED = "Cabana Exemplu - Vârful Exemplu"


def test_numele_desenat_din_varf_spre_cabana_e_inversat_cu_incredere_low() -> None:
    # Traseul pornește din vârf: prima punct lângă vârf, ultimul lângă cabană.
    assembled = route([[(LON, END - STEP * k) for k in range(41)]])
    result = decide_direction(assembled, {"name": INVERTED}, [HUT(), PEAK()])
    assert result == DirectionResult(True, "low", "name", "Cabana Exemplu", "Vârful Exemplu")


def test_numele_in_sensul_existent_se_pastreaza() -> None:
    result = decide_direction(route(), {"name": INVERTED}, [HUT(), PEAK()])
    assert result == DirectionResult(False, "low", "name", "Cabana Exemplu", "Vârful Exemplu")


@pytest.mark.parametrize("separator", [" - ", " – ", " — ", "–", "—", " -> ", "→"])
def test_separatorii_numelui(separator: str) -> None:
    assembled = route([[(LON, END - STEP * k) for k in range(41)]])
    name = f"Cabana Exemplu{separator}Vârful Exemplu"
    assert decide_direction(assembled, {"name": name}, [HUT(), PEAK()]).reversed is True


def test_cratima_fara_spatii_nu_desparte_numele() -> None:
    result = decide_direction(route(), {"name": "Piatra-Craiului"}, [HUT(), PEAK()])
    assert result == DirectionResult(False, "unknown", "none", None, None)


def test_etichetele_from_to_au_prioritate_fata_de_nume() -> None:
    assembled = route([[(LON, END - STEP * k) for k in range(41)]])
    tags = {
        "from": "Cabana Exemplu",
        "to": "Vârful Exemplu",
        "name": "Vârful Exemplu - Cabana Exemplu",
    }
    result = decide_direction(assembled, tags, [HUT(), PEAK()])
    assert result == DirectionResult(
        True, "high", "from_to_tags", "Cabana Exemplu", "Vârful Exemplu"
    )


def test_o_singura_eticheta_ajunge() -> None:
    result = decide_direction(route(), {"to": "Varful Exemplu"}, [PEAK()])
    assert result == DirectionResult(False, "high", "from_to_tags", None, "Varful Exemplu")


def test_potrivirea_foloseste_alt_name_si_name_hu_si_ignora_diacriticele() -> None:
    places = [
        poi("Altceva", START, "alpine_hut", alt_name="Cabana Exemplu"),
        poi("Csúcs", END, "peak", **{"name:hu": "Vârful Exemplu"}),
    ]
    result = decide_direction(route(), {"name": "cabana exemplu - varful exemplu"}, places)
    assert result.reversed is False and result.confidence == "low"


def test_bucla_nu_se_inverseaza() -> None:
    loop = route([[(LON, LAT), (LON, LAT + 0.01), (LON + 0.001, LAT)]])
    result = decide_direction(loop, {"from": "Cabana Exemplu", "to": "Vârful Exemplu"}, [HUT()])
    assert result == DirectionResult(False, "unknown", "loop", "Cabana Exemplu", "Vârful Exemplu")


def test_potrivirile_contradictorii_nu_inverseaza() -> None:
    # `from` se potrivește și la start, și la final (loc la 1 km de ambele nu; două locuri omonime).
    places = [poi("Cabana Exemplu", START, "alpine_hut"), poi("Cabana Exemplu", END, "alpine_hut")]
    result = decide_direction(route(), {"from": "Cabana Exemplu"}, places)
    assert result == DirectionResult(False, "unknown", "contradictory", "Cabana Exemplu", None)
    # `from` lângă start, dar `to` tot lângă start.
    both = decide_direction(
        route(),
        {"from": "Cabana Exemplu", "to": "Vârful Exemplu"},
        [HUT(), poi("Vârful Exemplu", START)],
    )
    assert both.reason == "contradictory" and both.reversed is False


def test_fara_potrivire_pastreaza_si_nu_inventeaza_nume() -> None:
    result = decide_direction(route(), {"name": INVERTED}, [poi("Alt loc", START)])
    assert result == DirectionResult(False, "unknown", "none", None, None)


def test_loc_prea_departe_sau_categorie_neacceptata_nu_se_potriveste() -> None:
    far = poi("Cabana Exemplu", START + 0.02, "alpine_hut")  # ~2,2 km
    wrong = poi("Vârful Exemplu", END, "hotel")
    result = decide_direction(route(), {"name": INVERTED}, [far, wrong])
    assert result.reason == "none"


def test_normalize() -> None:
    assert normalize("Vârful  Ţarcu, (Șaua)") == "varful tarcu saua"


def test_inversarea_pastreaza_lungimea_si_inverseaza_portiunile_si_golurile() -> None:
    a = [(LON, LAT), (LON, LAT + 0.01)]
    b = [(LON, LAT + 0.02), (LON, LAT + 0.03)]
    c = [(LON, LAT + 0.04), (LON, LAT + 0.05)]
    assembled = AssembledRoute(
        parts=[a, b, c],
        alternatives=[[(1.0, 2.0), (3.0, 4.0)]],
        gaps=[Gap(0, 111), Gap(1, 222)],
        way_sequence=[WayUse(1, False, ""), WayUse(2, True, "")],
        warnings=[],
        length_m=3333,
    )
    kept = decide_direction(assembled, {}, [])
    assert apply_direction(assembled, kept) is assembled
    flipped = apply_direction(assembled, DirectionResult(True, "high", "from_to_tags", None, None))
    assert flipped.parts == [c[::-1], b[::-1], a[::-1]]
    assert flipped.gaps == [Gap(0, 222), Gap(1, 111)]
    assert flipped.length_m == 3333
    assert flipped.alternatives == assembled.alternatives
    assert flipped.way_sequence == [WayUse(2, False, ""), WayUse(1, True, "")]
    again = apply_direction(flipped, DirectionResult(True, "high", "from_to_tags", None, None))
    assert again == assembled
    assert assembled.parts == [a, b, c]  # originalul nu se modifică

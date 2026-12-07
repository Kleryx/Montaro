"""Verifică structura fixture-ului de mers al trenurilor.

Structura e descrisă în docs/cercetare/mers-trenuri.md.
"""

import re
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

import pytest

FIXTURE = Path(__file__).parent.parent / "fixtures" / "transit" / "mers-tren-sintetic.xml"
MAX_BYTES = 200 * 1024

MT_ATTRS = {"MtValabilDeLa", "MtValabilPinaLa", "DataExport"}
TREN_ATTRS = {"CategorieTren", "Numar", "Operator"}
TRASA_ATTRS = {"Id", "CodStatieInitiala", "CodStatieFinala"}
ELEMENT_ATTRS = {
    "Secventa",
    "CodStaOrigine",
    "DenStaOrigine",
    "CodStaDest",
    "DenStaDestinatie",
    "OraP",
    "OraS",
    "Km",
    "StationareSecunde",
    "TipOprire",
}
CALENDAR_ATTRS = {"Tip", "DeLa", "PinaLa", "Zile"}
TIP_OPRIRE = {"C", "A", "N", "T"}
SECONDS_PER_DAY = 86_400


def _date(value: str) -> date:
    assert re.fullmatch(r"\d{8}", value), value
    return date(int(value[:4]), int(value[4:6]), int(value[6:8]))


@pytest.fixture(scope="module")
def root() -> ET.Element:
    # Fixture-ul e un fișier al nostru, din repo, nu o intrare externă.
    return ET.parse(FIXTURE).getroot()  # noqa: S314


def test_fixture_e_mic_si_marcat_sintetic() -> None:
    assert FIXTURE.stat().st_size <= MAX_BYTES
    assert "-sintetic" in FIXTURE.name


def test_radacina_si_antet(root: ET.Element) -> None:
    assert root.tag == "XmlIf"
    mts = root.findall("XmlMts/Mt")
    assert len(mts) == 1
    mt = mts[0]
    assert MT_ATTRS <= mt.attrib.keys()
    assert _date(mt.attrib["MtValabilDeLa"]) < _date(mt.attrib["MtValabilPinaLa"])


def test_trenuri_trase_si_elemente(root: ET.Element) -> None:
    trenuri = root.findall("XmlMts/Mt/Trenuri/Tren")
    assert len(trenuri) >= 2
    for tren in trenuri:
        assert TREN_ATTRS <= tren.attrib.keys()
        trase = tren.findall("Trase/Trasa")
        assert trase
        for trasa in trase:
            assert TRASA_ATTRS <= trasa.attrib.keys()
            elemente = trasa.findall("ElementTrasa")
            assert elemente
            secvente = [int(e.attrib["Secventa"]) for e in elemente]
            assert secvente == sorted(secvente)
            for element in elemente:
                assert ELEMENT_ATTRS <= element.attrib.keys()
                assert element.attrib["TipOprire"] in TIP_OPRIRE
                for ora in ("OraP", "OraS"):
                    assert 0 <= int(element.attrib[ora]) < SECONDS_PER_DAY
                assert int(element.attrib["Km"]) >= 0
            # Elementele sunt tronsoane legate: destinația unuia e originea următorului.
            for prev, nxt in zip(elemente, elemente[1:], strict=False):
                assert prev.attrib["CodStaDest"] == nxt.attrib["CodStaOrigine"]
            assert elemente[0].attrib["CodStaOrigine"] == trasa.attrib["CodStatieInitiala"]
            assert elemente[-1].attrib["CodStaDest"] == trasa.attrib["CodStatieFinala"]


def test_calendar(root: ET.Element) -> None:
    calendare = root.findall("XmlMts/Mt/Trenuri/Tren/RestrictiiTren/CalendarTren")
    assert calendare, "fixture-ul trebuie să conțină cel puțin un CalendarTren"
    assert any(c.attrib["Tip"] != "Da" for c in calendare), "lipsește un interval de excludere"
    for calendar in calendare:
        assert CALENDAR_ATTRS <= calendar.attrib.keys()
        assert _date(calendar.attrib["DeLa"]) <= _date(calendar.attrib["PinaLa"])
        zile = int(calendar.attrib["Zile"])
        assert zile & 0b111_1111, "Zile trebuie să aibă cel puțin o zi a săptămânii (bit 0 = luni)"
    # Trenul fără RestrictiiTren circulă zilnic: fixture-ul acoperă și cazul ăsta.
    assert any(t.find("RestrictiiTren") is None for t in root.iter("Tren"))


def test_tren_care_trece_de_miezul_noptii(root: ET.Element) -> None:
    gasit = False
    for element in root.iter("ElementTrasa"):
        if int(element.attrib["OraS"]) < int(element.attrib["OraP"]):
            gasit = True
    assert gasit, "fixture-ul trebuie să acopere un tronson care trece de miezul nopții"


def test_fara_coordonate(root: ET.Element) -> None:
    # Fișierele oficiale nu au coordonate pentru stații;
    # fixture-ul nu trebuie să sugereze contrariul.
    for element in root.iter():
        assert not {"Lat", "Lon", "Latitudine", "Longitudine"} & element.attrib.keys()

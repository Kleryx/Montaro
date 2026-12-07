"""POST /api/v1/gpx/export and `build_gpx`: valid GPX 1.1 with OSM attribution."""

from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from lxml import etree
from montaro_api.modules.gpx.service import build_gpx, parse_gpx

URL = "/api/v1/gpx/export"
SCHEMA = etree.XMLSchema(etree.parse(str(Path(__file__).parent / "gpx-1.1.xsd")))
NS = {"g": "http://www.topografix.com/GPX/1/1"}


def valid_document(xml: bytes) -> Any:
    doc = etree.fromstring(xml)
    SCHEMA.assertValid(doc)
    return doc


async def test_export_linestring_valid_dupa_schema(client: AsyncClient) -> None:
    payload = {
        "name": "Bușteni – Vârful Omu",
        "geometry": {
            "type": "LineString",
            "coordinates": [[25.45, 45.40, 900.0], [25.46, 45.41, 1000.0], [25.47, 45.42]],
        },
        "waypoints": [{"name": "Cabana Caraiman", "lon": 25.46, "lat": 45.41}],
    }
    response = await client.post(URL, json=payload)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("application/gpx+xml")
    assert (
        response.headers["content-disposition"] == 'attachment; filename="busteni-varful-omu.gpx"'
    )
    doc = valid_document(response.content)
    assert doc.get("version") == "1.1"
    assert doc.find("g:metadata/g:name", NS).text == "Bușteni – Vârful Omu"
    assert doc.find("g:metadata/g:desc", NS).text == "© OpenStreetMap contributors"
    copyright_ = doc.find("g:metadata/g:copyright", NS)
    assert copyright_.get("author") == "OpenStreetMap contributors"
    assert copyright_.find("g:license", NS).text == "https://opendatacommons.org/licenses/odbl/"
    points = doc.findall("g:trk/g:trkseg/g:trkpt", NS)
    assert [(p.get("lon"), p.get("lat")) for p in points] == [
        ("25.45", "45.4"),
        ("25.46", "45.41"),
        ("25.47", "45.42"),
    ]
    assert [p.findtext("g:ele", namespaces=NS) for p in points] == ["900.0", "1000.0", None]
    assert doc.find("g:wpt/g:name", NS).text == "Cabana Caraiman"


async def test_export_multilinestring_are_segmente(client: AsyncClient) -> None:
    payload = {
        "name": "Două părți",
        "geometry": {
            "type": "MultiLineString",
            "coordinates": [[[25.0, 45.0], [25.1, 45.1]], [[25.2, 45.2], [25.3, 45.3]]],
        },
    }
    response = await client.post(URL, json=payload)
    doc = valid_document(response.content)
    assert len(doc.findall("g:trk/g:trkseg", NS)) == 2


def test_export_se_poate_citi_inapoi() -> None:
    xml = build_gpx(
        "Dus-întors",
        {"type": "LineString", "coordinates": [[25.0, 45.0, 100.0], [25.1, 45.1, 200.0]]},
        [{"name": "Start", "lon": 25.0, "lat": 45.0}],
    )
    parsed = parse_gpx(xml.encode())
    assert parsed.tracks[0]["name"] == "Dus-întors"
    assert parsed.tracks[0]["geometry"]["coordinates"] == [[25.0, 45.0, 100.0], [25.1, 45.1, 200.0]]
    assert parsed.waypoints[0]["name"] == "Start"


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "", "geometry": {"type": "LineString", "coordinates": [[25, 45], [25.1, 45.1]]}},
        {
            "name": "x" * 121,
            "geometry": {"type": "LineString", "coordinates": [[25, 45], [25.1, 45.1]]},
        },
        {"name": "Punct", "geometry": {"type": "Point", "coordinates": [25, 45]}},
        {"name": "Scurt", "geometry": {"type": "LineString", "coordinates": [[25, 45]]}},
        {
            "name": "Lat greșit",
            "geometry": {"type": "LineString", "coordinates": [[25, 95], [25, 45]]},
        },
        {"name": "Fără geometrie"},
        {
            "name": "Waypoint greșit",
            "geometry": {"type": "LineString", "coordinates": [[25, 45], [25.1, 45.1]]},
            "waypoints": [{"name": "x", "lon": 200, "lat": 45}],
        },
    ],
)
async def test_export_validation_error(client: AsyncClient, payload: dict[str, Any]) -> None:
    response = await client.post(URL, json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"

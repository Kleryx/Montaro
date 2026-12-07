"""POST /api/v1/gpx/parse and `parse_gpx`: tracks, routes, waypoints, limits and unsafe XML."""

import math
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from httpx import AsyncClient
from montaro_api.core.errors import AppError
from montaro_api.modules.gpx.service import parse_gpx

URL = "/api/v1/gpx/parse"
MB = 1024 * 1024

HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n'
OPEN = '<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">'

SAMPLE = f"""{HEADER}{OPEN}
  <wpt lat="45.4458" lon="25.4567"><ele>2505</ele><name>Vârful Omu</name></wpt>
  <wpt lat="45.40" lon="25.45"><name>Fără altitudine</name></wpt>
  <rte><name>Ruta</name>
    <rtept lat="45.40" lon="25.45"><ele>900</ele></rtept>
    <rtept lat="45.41" lon="25.46"><ele>1000</ele></rtept>
  </rte>
  <trk><name>Ziua 1</name>
    <trkseg>
      <trkpt lat="45.40" lon="25.45"><ele>900.5</ele></trkpt>
      <trkpt lat="45.41" lon="25.46"><ele>1000</ele></trkpt>
    </trkseg>
    <trkseg>
      <trkpt lat="45.41" lon="25.46"><ele>1000</ele></trkpt>
      <trkpt lat="45.42" lon="25.47"><ele>1100</ele></trkpt>
    </trkseg>
  </trk>
  <trk><name>Ziua 2</name>
    <trkseg>
      <trkpt lat="45.42" lon="25.47"><ele>1100</ele></trkpt>
      <trkpt lat="45.43" lon="25.48"><ele>1200</ele></trkpt>
      <trkpt lat="45.44" lon="25.49"><ele>1300</ele></trkpt>
    </trkseg>
  </trk>
</gpx>
"""


def upload(content: bytes | str, filename: str = "traseu.gpx") -> dict[str, tuple[str, bytes, str]]:
    data = content.encode() if isinstance(content, str) else content
    return {"file": (filename, data, "application/gpx+xml")}


async def test_doua_trackuri_o_ruta_si_altitudini(client: AsyncClient) -> None:
    response = await client.post(URL, files=upload(SAMPLE))
    assert response.status_code == 200, response.text
    body = response.json()
    assert [t["name"] for t in body["tracks"]] == ["Ziua 1", "Ziua 1 (2)", "Ziua 2"]
    first = body["tracks"][0]
    assert first["geometry"] == {
        "type": "LineString",
        "coordinates": [[25.45, 45.40, 900.5], [25.46, 45.41, 1000.0]],
    }
    assert first["points"] == 2
    assert 1300 < first["length_m"] < 1450
    assert body["tracks"][2]["points"] == 3
    assert len(body["routes"]) == 1
    assert body["routes"][0]["name"] == "Ruta"
    assert body["routes"][0]["geometry"]["coordinates"][1] == [25.46, 45.41, 1000.0]
    assert body["waypoints"] == [
        {"name": "Vârful Omu", "lon": 25.4567, "lat": 45.4458, "ele_m": 2505.0},
        {"name": "Fără altitudine", "lon": 25.45, "lat": 45.40, "ele_m": None},
    ]
    assert body["warnings"] == []


async def test_gpx_1_0(client: AsyncClient) -> None:
    text = (
        HEADER
        + '<gpx version="1.0" creator="t" xmlns="http://www.topografix.com/GPX/1/0">'
        + '<trk><trkseg><trkpt lat="45" lon="25"/><trkpt lat="45.1" lon="25.1"/></trkseg></trk>'
        + "</gpx>"
    )
    body = (await client.post(URL, files=upload(text))).json()
    assert body["tracks"][0]["name"] is None
    assert body["tracks"][0]["geometry"]["coordinates"] == [[25.0, 45.0], [25.1, 45.1]]


def test_altitudine_partiala_nu_inventeaza() -> None:
    text = (
        f"{HEADER}{OPEN}<trk><trkseg>"
        '<trkpt lat="45" lon="25"><ele>100</ele></trkpt><trkpt lat="45.1" lon="25.1"/>'
        "</trkseg></trk></gpx>"
    )
    result = parse_gpx(text.encode())
    assert result.tracks[0]["geometry"]["coordinates"] == [[25.0, 45.0], [25.1, 45.1]]
    assert result.warnings == [{"code": "elevation_incomplete", "details": {"name": None}}]


async def test_entitate_externa_e_respinsa(client: AsyncClient, tmp_path: Path) -> None:
    secret = tmp_path / "secret.txt"
    secret.write_text("NU-TREBUIE-CITIT")
    text = (
        HEADER
        + f'<!DOCTYPE gpx [<!ENTITY xxe SYSTEM "file://{secret}">]>'
        + OPEN
        + '<wpt lat="45" lon="25"><name>&xxe;</name></wpt></gpx>'
    )
    response = await client.post(URL, files=upload(text))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_gpx"
    assert "NU-TREBUIE-CITIT" not in response.text


async def test_dtd_fara_entitati_e_respins(client: AsyncClient) -> None:
    text = HEADER + "<!DOCTYPE gpx>" + OPEN + '<wpt lat="45" lon="25"/></gpx>'
    response = await client.post(URL, files=upload(text))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_gpx"


@pytest.mark.parametrize(
    "content",
    [
        "nu e xml",
        HEADER + "<kml xmlns='http://www.opengis.net/kml/2.2'><Document/></kml>",
        HEADER + "<gpx><trk>",
        b"\xff\xfe\x00garbage",
    ],
    ids=["text", "kml", "xml-rupt", "binar"],
)
async def test_format_invalid(client: AsyncClient, content: str | bytes) -> None:
    response = await client.post(URL, files=upload(content))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_gpx"


async def test_extensie_gresita(client: AsyncClient) -> None:
    response = await client.post(URL, files=upload(SAMPLE, filename="traseu.kml"))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_gpx"


async def test_fara_puncte(client: AsyncClient) -> None:
    response = await client.post(URL, files=upload(f"{HEADER}{OPEN}<trk><trkseg/></trk></gpx>"))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "empty_gpx"


async def test_fara_fisier(client: AsyncClient) -> None:
    response = await client.post(URL, data={"altceva": "x"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def _big_track(points: int) -> bytes:
    # A line about 3 m between points that zig-zags every 25 points: the turns stay, the
    # points on the straight stretches go, so the result is far smaller but not trivial.
    rows = []
    for i in range(points):
        lat = 45.40 + i * 0.00003
        lon = 25.45 + (0.00004 if i % 50 < 25 else 0.0) + i * 0.000001
        rows.append(f'<trkpt lat="{lat:.7f}" lon="{lon:.7f}"><ele>{1000 + i % 7}</ele></trkpt>')
    return (
        f"{HEADER}{OPEN}<trk><name>Lung</name><trkseg>{''.join(rows)}</trkseg></trk></gpx>".encode()
    )


async def test_track_de_52000_puncte_e_simplificat(client: AsyncClient) -> None:
    response = await client.post(URL, files=upload(_big_track(52_000)))
    assert response.status_code == 200
    body = response.json()
    track = body["tracks"][0]
    assert track["points"] < 20_000
    assert len(track["geometry"]["coordinates"]) == track["points"]
    assert all(len(c) == 3 for c in track["geometry"]["coordinates"])
    assert body["warnings"] == [
        {
            "code": "track_simplified",
            "details": {"from_points": 52_000, "to_points": track["points"]},
        }
    ]
    assert not math.isclose(track["length_m"], 0)


async def test_fisier_de_11_mb_e_respins_fara_sa_fie_citit(client: AsyncClient) -> None:
    sent = 0

    chunks = 44  # 11 MB in pieces of 256 KB

    async def body() -> AsyncIterator[bytes]:
        nonlocal sent
        for _ in range(chunks):
            sent += 1
            yield b"x" * (MB // 4)

    # Without Content-Length (chunked): reading stops just after the limit.
    response = await client.post(
        URL, content=body(), headers={"Content-Type": "multipart/form-data; boundary=b"}
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"
    assert sent < chunks


async def test_content_length_prea_mare_e_respins_imediat(client: AsyncClient) -> None:
    sent = 0

    async def body() -> AsyncIterator[bytes]:
        nonlocal sent
        for _ in range(11):
            sent += 1
            yield b"x" * MB

    response = await client.post(
        URL,
        content=body(),
        headers={
            "Content-Type": "multipart/form-data; boundary=b",
            "Content-Length": str(11 * MB),
        },
    )
    assert response.status_code == 413
    assert sent <= 1


async def test_fisier_peste_10_mb_in_limita_corpului(client: AsyncClient) -> None:
    data = b" " * (10 * MB + 10)
    response = await client.post(URL, files=upload(data))
    assert response.status_code == 413


def test_parse_gpx_ridica_erori_de_aplicatie() -> None:
    with pytest.raises(AppError) as error:
        parse_gpx(b"<gpx xmlns='http://www.topografix.com/GPX/1/1'/>")
    assert error.value.code == "empty_gpx"

"""Contours: gdal_contour call, GeoJSONSeq import, simplification and atomic replacement."""

import json
import threading
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import pytest
from montaro_pipelines.tiles.contours import (
    ContourLine,
    ContourTiles,
    GdalError,
    NoDemError,
    build_contours,
    gdal_contour_command,
    load_contours,
    read_geojsonseq,
    simplify_5m,
)
from montaro_pipelines.tiles.trails import NoTilesError
from pmtiles.reader import MmapSource, Reader
from shapely.geometry import LineString

# Test data in the Bucegi area: one line every 20 m, three altitudes.
LINES = {
    1500: [[25.40, 45.40], [25.45, 45.401], [25.50, 45.40]],
    1520: [[25.40, 45.41], [25.45, 45.411], [25.50, 45.41]],
    1600: [[25.40, 45.42], [25.45, 45.421], [25.50, 45.42]],
}


def feature(ele: float | None, coords: list[list[float]], kind: str = "LineString") -> str:
    props: dict[str, Any] = {} if ele is None else {"ele_m": ele}
    return json.dumps(
        {
            "type": "Feature",
            "properties": props,
            "geometry": {"type": kind, "coordinates": coords},
        }
    )


class FakeGdal:
    """Replaces the `gdal_contour` subprocess: records the calls and writes a GeoJSONSeq."""

    def __init__(self, lines: dict[int, list[list[float]]] | None = None, code: int = 0) -> None:
        self.lines = LINES if lines is None else lines
        self.code = code
        self.calls: list[list[str]] = []

    def __call__(self, command: Sequence[str]) -> int:
        self.calls.append(list(command))
        if self.code == 0:
            body = "\n".join(feature(float(e), c) for e, c in self.lines.items())
            Path(command[-1]).write_text(body + "\n", encoding="utf-8")
        return self.code


@pytest.fixture
def dem_dir(tmp_path: Path) -> Path:
    folder = tmp_path / "dem"
    folder.mkdir()
    (folder / "Copernicus_DSM_COG_10_N45_00_E025_00_DEM.tif").write_bytes(b"")
    return folder


def archive_elevations(path: Path, z: int) -> set[int]:
    """Altitudes of every feature in every tile of zoom `z` of the archive."""
    import gzip

    import mapbox_vector_tile
    from pmtiles.tile import tileid_to_zxy

    found: set[int] = set()
    with path.open("rb") as handle:
        reader = Reader(MmapSource(handle))
        tiles = ContourTiles(ContourLine(ele, LineString(c)) for ele, c in LINES.items()).tile_ids()
        for tile_id in tiles:
            tz, x, y = tileid_to_zxy(tile_id)
            if tz != z:
                continue
            raw = reader.get(tz, x, y)
            if not raw:
                continue
            decoded = mapbox_vector_tile.decode(gzip.decompress(raw))
            found |= {int(f["properties"]["ele_m"]) for f in decoded["contours"]["features"]}
    return found


def test_gdal_contour_primeste_argumentele_corecte(tmp_path: Path) -> None:
    command = gdal_contour_command(Path("in.tif"), tmp_path / "out.geojsonl")
    assert command == [
        "gdal_contour",
        "-i",
        "20",
        "-a",
        "ele_m",
        "-f",
        "GeoJSONSeq",
        "in.tif",
        str(tmp_path / "out.geojsonl"),
    ]


def test_subprocess_simulat_apelat_pentru_fiecare_tile(dem_dir: Path) -> None:
    (dem_dir / "alt.tif").write_bytes(b"")
    fake = FakeGdal()
    load_contours(dem_dir, runner=fake)
    assert [c[:7] for c in fake.calls] == [
        ["gdal_contour", "-i", "20", "-a", "ele_m", "-f", "GeoJSONSeq"]
    ] * 2
    assert [Path(c[7]).name for c in fake.calls] == sorted(p.name for p in dem_dir.glob("*.tif"))


def test_liniile_au_altitudinea_corecta(dem_dir: Path) -> None:
    lines = load_contours(dem_dir, runner=FakeGdal())
    assert sorted(line.ele_m for line in lines) == [1500, 1520, 1600]
    assert all(isinstance(line.ele_m, int) for line in lines)


def test_geojsonseq_sare_peste_elemente_fara_altitudine_sau_fara_linie(tmp_path: Path) -> None:
    path = tmp_path / "c.geojsonl"
    path.write_text(
        "\n".join(
            [
                "\x1e" + feature(1000.0, [[25.0, 45.0], [25.1, 45.0]]),
                feature(None, [[25.0, 45.0], [25.1, 45.0]]),
                feature(1020.0, [[25.0, 45.0]], "Point"),
                feature(
                    1040.0,
                    [[[25.0, 45.1], [25.1, 45.1]], [[25.2, 45.1], [25.3, 45.1]]],
                    "MultiLineString",
                ),
                "",
            ]
        ),
        encoding="utf-8",
    )
    assert [line.ele_m for line in read_geojsonseq(path)] == [1000, 1040, 1040]


def test_simplificare_la_5_m() -> None:
    # A bump of about 2 m disappears; one of about 30 m stays.
    flat = LineString([(25.0, 45.0), (25.0005, 45.00002), (25.001, 45.0)])
    steep = LineString([(25.0, 45.0), (25.0005, 45.00027), (25.001, 45.0)])
    assert len(simplify_5m(flat).coords) == 2
    assert len(simplify_5m(steep).coords) == 3


def test_fara_dem_eroare_clara(tmp_path: Path) -> None:
    with pytest.raises(NoDemError, match="dem download"):
        load_contours(tmp_path, runner=FakeGdal())


def test_gdal_care_pica_nu_atinge_fisierul_vechi(dem_dir: Path, tmp_path: Path) -> None:
    out = tmp_path / "tiles" / "contours.pmtiles"
    build_contours(dem_dir, out, runner=FakeGdal())
    before = out.read_bytes()
    with pytest.raises(GdalError, match="codul 3"):
        build_contours(dem_dir, out, runner=FakeGdal(code=3))
    assert out.read_bytes() == before


def test_fara_curbe_fisierul_vechi_ramane(dem_dir: Path, tmp_path: Path) -> None:
    out = tmp_path / "contours.pmtiles"
    build_contours(dem_dir, out, runner=FakeGdal())
    before = out.read_bytes()
    with pytest.raises(NoTilesError):
        build_contours(dem_dir, out, runner=FakeGdal(lines={}))
    assert out.read_bytes() == before
    assert not list(tmp_path.glob("*.partial"))


def test_inlocuire_atomica_interogare_concurenta(dem_dir: Path, tmp_path: Path) -> None:
    """While a new archive is being built, readers always see the complete old one."""
    out = tmp_path / "contours.pmtiles"
    build_contours(dem_dir, out, runner=FakeGdal())
    assert archive_elevations(out, 13) == {1500, 1520, 1600}

    seen: list[set[int]] = []
    midway = threading.Event()
    release = threading.Event()
    first = True

    def hold() -> None:
        nonlocal first
        if first:
            first = False
            midway.set()
            assert release.wait(10)

    new_lines = {2000: [[25.40, 45.40], [25.50, 45.40]]}
    worker = threading.Thread(
        target=lambda: build_contours(dem_dir, out, runner=FakeGdal(new_lines), on_tile=hold)
    )
    worker.start()
    try:
        assert midway.wait(10)
        assert out.with_name(out.name + ".partial").exists()  # the new file is still being written
        seen.append(archive_elevations(out, 13))  # concurrent query
    finally:
        release.set()
        worker.join(10)
    assert seen == [{1500, 1520, 1600}]
    assert not out.with_name(out.name + ".partial").exists()

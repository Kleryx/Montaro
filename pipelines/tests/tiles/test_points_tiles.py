"""The `trailheads` and `pois` tile sources: clustering, ranks, zoom rules, MVT and PMTiles."""

import io
import uuid
from pathlib import Path
from typing import Any

import mapbox_vector_tile
import pytest
from montaro_pipelines.tiles.points import (
    Point,
    PointTiles,
    cluster_points,
    poi_rank,
    write_pmtiles,
)
from montaro_pipelines.tiles.trails import NoTilesError, lonlat_to_tile
from pmtiles.reader import MemorySource, Reader

LON, LAT = 25.46, 45.405


def start(i: int) -> Point:
    # 50 starts within about 300 m of each other.
    return Point(
        LON + (i % 10) * 0.0003,
        LAT + (i // 10) * 0.0003,
        {
            "trail_id": f"t{i}",
            "slug": f"traseu-{i}",
            "name": f"Traseu {i}",
            "marking_shape": "stripe",
            "marking_color": "red",
        },
    )


def decode(tiles: PointTiles, z: int, lon: float = LON, lat: float = LAT) -> list[dict[str, Any]]:
    x, y = lonlat_to_tile(lon, lat, z)
    data = tiles.tile(z, x, y)
    if not data:
        return []
    layer = mapbox_vector_tile.decode(data, default_options={"y_coord_down": True})[tiles.layer]
    return list(layer["features"])


def poi(category: str, ele: float | None, i: int = 0) -> Point:
    return Point(
        LON + i * 0.001,
        LAT,
        {"id": f"p{i}", "category": category, "rank": poi_rank(category, ele), "ele_m": ele},
    )


def test_cincizeci_de_porniri_un_singur_grup_la_zoom_9() -> None:
    tiles = PointTiles.trailheads([start(i) for i in range(50)])
    features = decode(tiles, 9)
    assert len(features) == 1
    assert features[0]["properties"] == {"cluster": True, "point_count": 50}


def test_cincizeci_de_porniri_la_zoom_12_sunt_cincizeci_de_puncte() -> None:
    tiles = PointTiles.trailheads([start(i) for i in range(50)])
    features = decode(tiles, 12)
    assert len(features) == 50
    props = features[0]["properties"]
    assert props["cluster"] is False
    assert {"trail_id", "slug", "name", "marking_shape", "marking_color"} <= set(props)


def test_limita_zoom_10_grupat_zoom_11_individual() -> None:
    tiles = PointTiles.trailheads([start(i) for i in range(50)])
    assert all(f["properties"]["cluster"] for f in decode(tiles, 10))
    assert len(decode(tiles, 11)) == 50


def test_puncte_departate_nu_se_grupeaza() -> None:
    points = [Point(24.0, 45.0), Point(26.0, 46.0)]
    assert [p.properties["point_count"] for p in cluster_points(points, 9)] == [1, 1]


def test_centrul_grupului_e_media_punctelor() -> None:
    (cluster,) = cluster_points([Point(25.0, 45.0), Point(25.001, 45.001)], 6)
    assert cluster.lon == pytest.approx(25.0005)
    assert cluster.lat == pytest.approx(45.0005)


def test_zero_porniri_nu_da_fisier(tmp_path: Path) -> None:
    out = tmp_path / "trailheads.pmtiles"
    with pytest.raises(NoTilesError):
        write_pmtiles(PointTiles.trailheads([]), out)
    assert not out.exists()
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize(
    ("category", "ele", "rank"),
    [
        ("peak", 2100, 1),
        ("peak", 2000, 1),
        ("peak", 1500, 2),
        ("peak", None, 2),
        ("alpine_hut", None, 1),
        ("mountain_rescue", None, 1),
        ("shelter", None, 2),
        ("wilderness_hut", None, 2),
        ("spring", None, 2),
        ("drinking_water", None, 2),
        ("viewpoint", None, 2),
        ("parking", None, 3),
        ("saddle", None, 3),
    ],
)
def test_rangul(category: str, ele: float | None, rank: int) -> None:
    assert poi_rank(category, ele) == rank


def test_varf_de_2100_m_apare_de_la_zoom_10() -> None:
    tiles = PointTiles.pois([poi("peak", 2100)])
    assert decode(tiles, 9) == []
    (feature,) = decode(tiles, 10)
    assert feature["properties"] == {"id": "p0", "category": "peak", "rank": 1, "ele_m": 2100}


def test_varf_de_1500_m_apare_de_la_zoom_12() -> None:
    tiles = PointTiles.pois([poi("peak", 1500)])
    assert decode(tiles, 11) == []
    assert len(decode(tiles, 12)) == 1


def test_parcarea_apare_de_la_zoom_14() -> None:
    tiles = PointTiles.pois([poi("parking", None)])
    assert decode(tiles, 13) == []
    assert len(decode(tiles, 14)) == 1


def test_poi_nu_se_grupeaza() -> None:
    tiles = PointTiles.pois([poi("alpine_hut", None, i) for i in range(5)])
    assert len(decode(tiles, 10)) >= 1
    assert sum(len(decode(tiles, 16, LON + i * 0.001)) for i in range(5)) >= 5
    assert all("point_count" not in f["properties"] for f in decode(tiles, 10))


def test_pmtiles_se_citeste_inapoi(tmp_path: Path) -> None:
    out = tmp_path / "pois.pmtiles"
    tiles = PointTiles.pois([poi("peak", 2100), poi("parking", None, 1)])
    count = write_pmtiles(tiles, out)
    assert count > 0
    reader = Reader(MemorySource(out.read_bytes()))
    header = reader.header()
    assert (header["min_zoom"], header["max_zoom"]) == (10, 16)
    z, x, y = 10, *lonlat_to_tile(LON, LAT, 10)
    assert reader.get(z, x, y)


def test_pmtiles_in_memorie() -> None:
    buf = io.BytesIO()
    assert write_pmtiles(PointTiles.trailheads([start(0)]), buf) > 0


def test_incarcare_pois_ignora_cele_retrase(mongo: Any) -> None:
    def doc(i: int, category: str, status: str, ele: float | None) -> dict[str, Any]:
        return {
            "_id": uuid.uuid4(),
            "category": category,
            "geom": {"type": "Point", "coordinates": [LON + i * 0.001, LAT]},
            "status": status,
            "ele_m": ele,
            "tags": {"name": f"Loc {i}"},
        }

    mongo.pois.insert_many(
        [
            doc(0, "peak", "active", 2100),
            doc(1, "peak", "retired", 2300),
            doc(2, "parking", "active", None),
        ]
    )
    tiles = PointTiles.load_pois(mongo)
    names = {p.properties["name"] for p in tiles.all_points}
    assert names == {"Loc 0", "Loc 2"}
    assert {p.properties["rank"] for p in tiles.all_points} == {1, 3}

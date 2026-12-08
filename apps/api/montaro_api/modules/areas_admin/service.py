"""Editorial massif outlines: validation, trail links and search refresh.

SQL to MongoDB: the `trail_areas` rows of a massif are recomputed with a `$geoIntersects` query
on the 2dsphere index of `trails.geom` (the former `ST_Intersects`); the area is measured with
Shapely in Stereo 70 (EPSG:3844) instead of `ST_Area(geography)`.
"""

import math
import uuid
from typing import Any

from pymongo.errors import OperationFailure, WriteError
from pyproj import Transformer
from shapely.geometry import mapping, shape
from shapely.ops import transform

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.text import normalize
from montaro_api.modules.alerts.service import COVERAGE
from montaro_api.modules.areas_admin.schemas import AreaOut
from montaro_api.modules.search.service import search_refresh

KIND = "massif"
SOURCE = "editor"
MAX_AREA_KM2 = 5000.0
NAME_MIN, NAME_MAX = 2, 80

# Stereo 70 (EPSG:3844) is metric over all of Romania.
_to_metric = Transformer.from_crs(4326, 3844, always_xy=True).transform


def area_km2(geometry: Any) -> float:
    return float(transform(_to_metric, geometry).area) / 1_000_000


def to_out(doc: Document, trail_count: int | None) -> AreaOut:
    return AreaOut(
        id=doc["_id"],
        kind="massif",
        name=doc["name"],
        geometry=doc["geom"],
        source=doc["source"],
        editable=doc["source"] == SOURCE,
        area_km2=round(area_km2(shape(doc["geom"])), 2),
        trail_count=trail_count,
        updated_at=doc.get("updated_at"),
    )


def audit_view(doc: Document | None) -> dict[str, Any] | None:
    """The massif as plain JSON-like data for `audit_log` (before and after states)."""
    if doc is None:
        return None
    return {
        "id": str(doc["_id"]),
        "kind": doc["kind"],
        "name": doc["name"],
        "source": doc["source"],
        "geometry": doc["geom"],
    }


# --- validation ------------------------------------------------------------------------------


def clean_name(value: str) -> str:
    name = " ".join(value.split())
    if not NAME_MIN <= len(name) <= NAME_MAX:
        raise AppError("invalid_name", 422, f"The name must have {NAME_MIN}-{NAME_MAX} characters.")
    return name


def parse_geometry(value: dict[str, Any]) -> Any:
    """A valid MultiPolygon inside the coverage box and at most `MAX_AREA_KM2`, or an `AppError`."""
    invalid = AppError("invalid_geometry", 422, "The outline is not a valid MultiPolygon.")
    try:
        if value.get("type") != "MultiPolygon":
            raise ValueError("not a MultiPolygon")
        geometry = shape(value)
        if geometry.is_empty or not geometry.is_valid:
            raise ValueError("invalid")
        west, south, east, north = geometry.bounds
        if not all(math.isfinite(x) for x in (west, south, east, north)):
            raise ValueError("not finite")
    except Exception as exc:
        raise invalid from exc
    if abs(west) > 180 or abs(east) > 180 or abs(south) > 90 or abs(north) > 90:
        raise invalid
    c_west, c_south, c_east, c_north = COVERAGE
    if west < c_west or east > c_east or south < c_south or north > c_north:
        raise AppError("outside_coverage", 422, "The outline is outside the covered area.")
    if area_km2(geometry) > MAX_AREA_KM2:
        raise AppError("area_too_large", 422, f"The outline exceeds {MAX_AREA_KM2:.0f} km².")
    return geometry


async def ensure_name_free(db: Database, name: str, own_id: uuid.UUID | None) -> None:
    query: Document = {"kind": KIND, "status": "active", "name_normalized": normalize(name)}
    if own_id is not None:
        query["_id"] = {"$ne": own_id}
    if await db[m.AREAS].find_one(query, projection={"_id": 1}) is not None:
        raise AppError("name_taken", 422, "Another massif already has this name.")


# --- trail links -----------------------------------------------------------------------------


async def relink_trails(db: Database, area_id: uuid.UUID, geometry: dict[str, Any]) -> int:
    """Replaces the `trail_areas` links of the massif with the active trails crossing it."""
    cursor = db[m.TRAILS].find(
        {"status": "active", "geom": {"$geoIntersects": {"$geometry": geometry}}}, {"_id": 1}
    )
    links = [{"trail_id": doc["_id"], "area_id": area_id} async for doc in cursor]
    await db[m.TRAIL_AREAS].delete_many({"area_id": area_id})
    if links:
        await db[m.TRAIL_AREAS].insert_many(links)
    return len(links)


# --- reads -----------------------------------------------------------------------------------


async def get_massif(db: Database, area_id: uuid.UUID) -> Document:
    doc = await db[m.AREAS].find_one({"_id": area_id, "kind": KIND, "status": "active"})
    if doc is None:
        raise AppError("not_found", 404, "Massif not found.")
    return doc


def ensure_editable(doc: Document) -> None:
    if doc["source"] != SOURCE:
        raise AppError("not_editable", 403, "Imported massifs cannot be changed here.")


async def trail_counts(db: Database) -> dict[uuid.UUID, int]:
    rows = await db[m.TRAIL_AREAS].aggregate([{"$group": {"_id": "$area_id", "n": {"$sum": 1}}}])
    return {row["_id"]: row["n"] async for row in rows}


async def list_massifs(db: Database) -> list[AreaOut]:
    docs = [d async for d in db[m.AREAS].find({"kind": KIND, "status": "active"})]
    docs.sort(key=lambda d: d["name_normalized"])
    counts = await trail_counts(db)
    return [to_out(d, counts.get(d["_id"], 0)) for d in docs]


# --- writes ----------------------------------------------------------------------------------


async def create_massif(db: Database, name: str, geometry: dict[str, Any]) -> Document:
    clean = clean_name(name)
    shape_ = parse_geometry(geometry)
    await ensure_name_free(db, clean, None)
    doc = m.new_document(m.AREAS, kind=KIND, name=clean, geom=mapping(shape_), source=SOURCE)
    try:
        await db[m.AREAS].insert_one(doc)
    except (WriteError, OperationFailure) as exc:
        # The 2dsphere index rejects shapes MongoDB cannot represent on the sphere.
        raise AppError("invalid_geometry", 422, "The outline is not a valid MultiPolygon.") from exc
    await relink_trails(db, doc["_id"], doc["geom"])
    await search_refresh(db)
    return doc


async def update_massif(
    db: Database, area_id: uuid.UUID, name: str | None, geometry: dict[str, Any] | None
) -> tuple[Document, Document]:
    before = await get_massif(db, area_id)
    ensure_editable(before)
    changes: Document = {}
    if name is not None:
        changes["name"] = clean_name(name)
        await ensure_name_free(db, changes["name"], area_id)
    if geometry is not None:
        changes["geom"] = mapping(parse_geometry(geometry))
    if changes:
        try:
            await db[m.AREAS].update_one({"_id": area_id}, {"$set": m.touch(changes)})
        except (WriteError, OperationFailure) as exc:
            raise AppError(
                "invalid_geometry", 422, "The outline is not a valid MultiPolygon."
            ) from exc
        if "geom" in changes:
            await relink_trails(db, area_id, changes["geom"])
        await search_refresh(db)
    return await get_massif(db, area_id), before


async def delete_massif(db: Database, area_id: uuid.UUID) -> Document:
    before = await get_massif(db, area_id)
    ensure_editable(before)
    await db[m.TRAIL_AREAS].delete_many({"area_id": area_id})
    await db[m.AREAS].delete_one({"_id": area_id})
    await search_refresh(db)
    return before

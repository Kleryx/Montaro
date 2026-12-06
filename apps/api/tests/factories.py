"""Test data factories. Geometries are small, valid shapes in the Romanian Carpathians."""

import uuid
from typing import Any

from geoalchemy2 import WKTElement
from montaro_api.core.models import Area, Poi, Trail, User
from sqlalchemy.ext.asyncio import AsyncSession

# Around Bucegi (lon, lat).
TRAIL_WKT = "MULTILINESTRING((25.4570 45.4040, 25.4610 45.4100, 25.4560 45.4180))"
POI_WKT = "POINT(25.4567 45.4458)"
AREA_WKT = "MULTIPOLYGON(((25.40 45.35, 25.55 45.35, 25.55 45.50, 25.40 45.50, 25.40 45.35)))"


def _suffix() -> str:
    return uuid.uuid4().hex[:8]


async def user_factory(session: AsyncSession, **overrides: Any) -> User:
    values: dict[str, Any] = {"email": f"user-{_suffix()}@exemplu.ro", "display_name": "Ana Pop"}
    values.update(overrides)
    user = User(**values)
    session.add(user)
    await session.flush()
    await session.refresh(user)
    return user


async def trail_factory(session: AsyncSession, **overrides: Any) -> Trail:
    suffix = _suffix()
    values: dict[str, Any] = {
        "slug": f"traseu-{suffix}",
        "osm_id": int(suffix, 16),
        "name": "Bușteni – Cabana Caraiman",
        "geom": WKTElement(TRAIL_WKT, srid=4326),
        "length_m": 1900,
    }
    values.update(overrides)
    trail = Trail(**values)
    session.add(trail)
    await session.flush()
    await session.refresh(trail)
    return trail


async def poi_factory(session: AsyncSession, **overrides: Any) -> Poi:
    suffix = _suffix()
    values: dict[str, Any] = {
        "osm_type": "n",
        "osm_id": int(suffix, 16),
        "category": "peak",
        "name": "Vârful Omu",
        "ele_m": 2505,
        "geom": WKTElement(POI_WKT, srid=4326),
    }
    values.update(overrides)
    poi = Poi(**values)
    session.add(poi)
    await session.flush()
    await session.refresh(poi)
    return poi


async def area_factory(session: AsyncSession, **overrides: Any) -> Area:
    suffix = _suffix()
    values: dict[str, Any] = {
        "kind": "protected_area",
        "name": "Parcul Natural Bucegi",
        "osm_type": "r",
        "osm_id": int(suffix, 16),
        "geom": WKTElement(AREA_WKT, srid=4326),
    }
    values.update(overrides)
    area = Area(**values)
    session.add(area)
    await session.flush()
    await session.refresh(area)
    return area

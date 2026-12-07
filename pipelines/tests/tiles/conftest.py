"""Test data for the trails tiles: three trails sharing one path, plus a retired trail.

Each test gets a fresh MongoDB database with the full schema, dropped afterwards.
"""

import asyncio
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import CODEC_OPTIONS, make_client
from montaro_api.core.schema import ensure_schema
from pymongo import MongoClient
from pymongo.database import Database

Document = dict[str, Any]

# A short path in the Bucegi area and a branch leaving it; the coordinates are test data.
SHARED_WAY = {"type": "LineString", "coordinates": [[25.45, 45.40], [25.46, 45.41], [25.47, 45.41]]}
BRANCH_WAY = {"type": "LineString", "coordinates": [[25.47, 45.41], [25.48, 45.42]]}
SHARED_WAY_ID = 1001
BRANCH_WAY_ID = 1002

# Inserted in an order different from the expected offsets.
TRAILS = [
    ("dot-red", {"shape": "dot", "color": "red"}, "active", "T2"),
    ("stripe-blue", {"shape": "stripe", "color": "blue"}, "active", None),
    ("stripe-red", {"shape": "stripe", "color": "red"}, "active", "T3"),
    ("retras", {"shape": "cross", "color": "yellow"}, "retired", None),
]
EXPECTED_ORDER = ["stripe-red", "stripe-blue", "dot-red"]


def _schema(url: str, name: str) -> None:
    async def run() -> None:
        client = make_client(url)
        try:
            await ensure_schema(client.get_database(name, codec_options=CODEC_OPTIONS))
        finally:
            await client.close()

    asyncio.run(run())


@pytest.fixture
def mongo() -> Iterator[Database[Document]]:
    url = get_settings().mongodb_url_test
    client: MongoClient[Document] = MongoClient(
        url, tz_aware=True, uuidRepresentation="standard", serverSelectionTimeoutMS=5000
    )
    try:
        client.admin.command("ping")
    except Exception:  # noqa: BLE001 - any failure means "no test database"
        client.close()
        pytest.skip("baza de test indisponibilă: rulează `make dev`")
    name = f"montaro_test_{uuid.uuid4().hex[:12]}"
    _schema(url, name)
    try:
        yield client.get_database(name, codec_options=CODEC_OPTIONS)
    finally:
        client.drop_database(name)
        client.close()


@pytest.fixture
def trails_db(mongo: Database[Document]) -> dict[str, Document]:
    """Loads the trails; returns them by slug."""
    mongo[m.TRAIL_WAYS].insert_many(
        [
            {
                "_id": SHARED_WAY_ID,
                "geom": SHARED_WAY,
                "highway": "path",
                "sac_scale": "mountain_hiking",
                "trail_visibility": "good",
                "surface": None,
            },  # noqa: E501
            {"_id": BRANCH_WAY_ID, "geom": BRANCH_WAY, "highway": "path"},
        ]
    )
    by_slug: dict[str, Document] = {}
    for slug, marking, status, sac in TRAILS:
        doc = m.new_document(
            m.TRAILS,
            slug=slug,
            osm_id=len(by_slug) + 1,
            name=f"Traseu {slug}",
            marking=marking,
            status=status,
            sac_scale_max=sac,
            geom={"type": "MultiLineString", "coordinates": [SHARED_WAY["coordinates"]]},
            length_m=1500,
        )
        mongo[m.TRAILS].insert_one(doc)
        by_slug[slug] = doc
        members = [
            m.new_document(
                m.TRAIL_WAY_MEMBERS, trail_id=doc["_id"], sequence=1, way_id=SHARED_WAY_ID
            )
        ]
        if slug == "stripe-red":
            members.append(
                m.new_document(
                    m.TRAIL_WAY_MEMBERS,
                    trail_id=doc["_id"],
                    sequence=2,
                    way_id=BRANCH_WAY_ID,
                    role="alternative",
                )
            )
        mongo[m.TRAIL_WAY_MEMBERS].insert_many(members)
    return by_slug

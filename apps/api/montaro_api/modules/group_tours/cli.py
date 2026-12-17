"""Demo guides with active tours, for testing the tours page (issue #1440).

    python -m montaro_api.cli group_tours demo-guides           # creates or refreshes them
    python -m montaro_api.cli group_tours demo-guides --remove  # deletes everything it created

Each demo guide is an account without a password (nobody can sign in with it), with an
e-mail on the reserved `.invalid` domain, an approved guide application that is not published
in the guides list, and published tours that start in the coming weeks on real trails. Names,
titles and descriptions say "Demo" in Romanian and English, so they are never taken for real
guides or tours. The ids are fixed (uuid5), so running the command again updates the same
documents and moves the tours back into the future instead of adding new ones.
"""

import asyncio
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Annotated, Any

import typer

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, database_of, make_client
from montaro_api.core.text import normalize
from montaro_api.modules.group_tours import service
from montaro_api.modules.group_tours.schema import GROUP_TOURS
from montaro_api.modules.guide_applications.schema import GUIDE_APPLICATIONS

app = typer.Typer(help="Guided tours.", no_args_is_help=True)

_NAMESPACE = uuid.UUID("6f1c2d4e-1440-4d3a-9b1e-6d656d6f6e74")
DEMO_DOMAIN = "montaro-demo.invalid"
DEMO_NOTE = (
    "Cont demo pentru testarea aplicației, nu un ghid real. "
    "Demo account for testing the app, not a real guide."
)
TOUR_NOTE = (
    "Tură demo pentru testarea aplicației: nu are loc în realitate și nu se plătește. "
    "Demo tour for testing the app: it does not take place and nothing is paid."
)


@dataclass(frozen=True)
class DemoTour:
    title: str
    days_ahead: int
    hour: int
    difficulty: str
    level: str
    capacity: int
    price_ron: int


@dataclass(frozen=True)
class DemoGuide:
    key: str
    name: str
    massif: str
    years: int
    tours: tuple[DemoTour, ...]
    avatar: str = "01-drumet"


GUIDES = (
    DemoGuide(
        "bucegi",
        "Ghid demo Bucegi",
        "Bucegi",
        8,
        (
            DemoTour("Demo: tură de o zi în Bucegi", 2, 7, "moderate", "intermediate", 10, 150),
            DemoTour("Demo: răsărit pe platou", 21, 5, "easy", "beginner", 12, 120),
        ),
        "07-alpinist",
    ),
    DemoGuide(
        "piatra-craiului",
        "Ghid demo Piatra Craiului",
        "Piatra Craiului",
        12,
        (
            DemoTour("Demo: creasta Pietrei Craiului", 10, 6, "demanding", "experienced", 6, 250),
            DemoTour("Demo: drumeție ușoară la poalele crestei", 28, 8, "easy", "beginner", 12, 100),
        ),
        "04-capra",
    ),
    DemoGuide(
        "fagaras",
        "Ghid demo Făgăraș",
        "Munții Făgăraș",
        5,
        (
            DemoTour("Demo: spre lacul glaciar", 14, 6, "moderate", "intermediate", 8, 200),
            DemoTour("Demo: weekend pe creasta Făgărașului", 35, 6, "demanding", "experienced", 6, 400),
        ),
    ),
)


def _id(*parts: str) -> uuid.UUID:
    return uuid.uuid5(_NAMESPACE, "/".join(parts))


def _email(guide: DemoGuide) -> str:
    return f"ghid-{guide.key}@{DEMO_DOMAIN}"


async def _trails_in(db: Database, massif: str, count: int) -> list[dict[str, Any]]:
    """Visible trails in the massif, the same ones on every run (smallest ids), one per tour."""
    area = await db[m.AREAS].find_one(
        {"kind": "massif", "name_normalized": normalize(massif)}, {"_id": 1}
    )
    if area is None:
        return []
    trail_ids = await db[m.TRAIL_AREAS].distinct("trail_id", {"area_id": area["_id"]})
    cursor = (
        db[m.TRAILS]
        .find(
            {"_id": {"$in": trail_ids}, "status": {"$nin": ["hidden", "retired"]}, "geom": {"$ne": None}},
            {"_id": 1, "name": 1, "geom": 1},
        )
        .sort("_id", 1)
        .limit(count)
    )
    return await cursor.to_list(length=count)


def _first_point(geom: dict[str, Any]) -> tuple[float, float]:
    coords = geom["coordinates"]
    while isinstance(coords[0], list):
        coords = coords[0]
    return float(coords[0]), float(coords[1])


async def _upsert(db: Database, collection: str, doc: dict[str, Any]) -> None:
    created_at = doc.pop("created_at")
    await db[collection].update_one(
        {"_id": doc["_id"]}, {"$set": doc, "$setOnInsert": {"created_at": created_at}}, upsert=True
    )


async def create_demo(db: Database) -> list[str]:
    now = m.now()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    lines: list[str] = []
    for guide in GUIDES:
        trails = await _trails_in(db, guide.massif, len(guide.tours))
        if not trails:
            lines.append(f"{guide.name}: no trail found in {guide.massif}, skipped")
            continue
        user_id = _id("user", guide.key)
        email = _email(guide)
        await _upsert(
            db,
            m.USERS,
            {
                "_id": user_id,
                "email": email,
                "email_lower": email.lower(),
                "display_name": guide.name,
                "avatar": guide.avatar,
                "locale": "ro",
                "email_verified_at": None,
                "deleted_at": None,
                "banned_until": None,
                "created_at": now,
                "updated_at": now,
            },
        )
        await _upsert(
            db,
            GUIDE_APPLICATIONS,
            {
                "_id": _id("application", guide.key),
                "user_id": user_id,
                "display_name": guide.name,
                "display_name_normalized": normalize(guide.name),
                "bio": DEMO_NOTE,
                "languages": ["ro", "en"],
                "area_ids": [],
                "years_experience": guide.years,
                "certification_label": "Demo, fără atestat / Demo, no certificate",
                "contact_url": None,
                "contact_public": False,
                "attestation": None,
                "status": "approved",
                "is_open": True,
                # Not listed among the verified guides: it only lets the account organize tours.
                "published": False,
                "decided_by": None,
                "decided_at": now,
                "verified_at": now,
                "note": DEMO_NOTE,
                "verification_note": DEMO_NOTE,
                "created_at": now,
                "updated_at": now,
            },
        )
        for index, tour in enumerate(guide.tours):
            # Each tour on its own trail, so they don't sit on top of each other on the map.
            trail = trails[index % len(trails)]
            lon, lat = _first_point(trail["geom"])
            area_ids = await service._massifs_of(db, trail["_id"])
            start_at = today + timedelta(days=tour.days_ahead, hours=tour.hour)
            await _upsert(
                db,
                GROUP_TOURS,
                {
                    "_id": _id("tour", guide.key, str(index)),
                    "organizer_id": user_id,
                    "title": tour.title,
                    "trail_id": trail["_id"],
                    "plan_id": None,
                    "area_ids": area_ids,
                    "start_at": start_at,
                    "meeting_point": {"lon": lon, "lat": lat, "label": "Demo: începutul traseului"},
                    "difficulty": tour.difficulty,
                    "required_level": tour.level,
                    "language": "ro",
                    "capacity": tour.capacity,
                    "participant_count": 0,
                    "cost": {"amount": tour.price_ron, "currency": "RON"},
                    "included": None,
                    "gear": None,
                    "description": TOUR_NOTE,
                    "status": "published",
                    "report_count": 0,
                    "published_at": now,
                    "created_at": now,
                    "updated_at": now,
                },
            )
        names = ", ".join(f"„{t.get('name')}”" for t in trails)
        lines.append(f"{guide.name}: {len(guide.tours)} tours on {names}")
    return lines


async def remove_demo(db: Database) -> list[str]:
    lines: list[str] = []
    for guide in GUIDES:
        user_id = _id("user", guide.key)
        for index in range(len(guide.tours)):
            await service.delete_tour_data(db, _id("tour", guide.key, str(index)))
        await db[GUIDE_APPLICATIONS].delete_one({"_id": _id("application", guide.key)})
        result = await db[m.USERS].delete_one({"_id": user_id, "email_lower": _email(guide)})
        lines.append(f"{guide.name}: removed" if result.deleted_count else f"{guide.name}: not found")
    return lines


async def _run(remove: bool) -> list[str]:
    client = make_client(get_settings().mongodb_url)
    try:
        db = database_of(client)
        return await (remove_demo(db) if remove else create_demo(db))
    finally:
        await client.close()


@app.command("demo-guides")
def demo_guides(
    remove: Annotated[bool, typer.Option(help="Delete the demo guides and their tours.")] = False,
) -> None:
    """Create (or refresh) three demo guides with published tours, marked as demo."""
    for line in asyncio.run(_run(remove)):
        typer.echo(line)

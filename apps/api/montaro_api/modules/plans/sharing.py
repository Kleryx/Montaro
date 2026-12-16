"""Sharing a saved plan (#1243): with accounts of the app, and through a secret link.

Nothing is shared unless the owner does it. The link carries a random token (256 bits) of which
only the SHA-256 hash is stored; it expires and the owner can stop it at any time. The public
view of a plan never contains the owner's name, e-mail or any other personal data.
SQL -> MongoDB: the join table `plan_shares` is a collection; the token column is a hash inside
the plan document.
"""

import base64
import hashlib
import re
import secrets
import uuid
from datetime import datetime, timedelta

from montaro_api.core import models as m
from montaro_api.core.background import in_background
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.modules.plans.schema import PLAN_SHARES, PLANS
from montaro_api.modules.plans.schemas import (
    LinkOut,
    PersonOut,
    PublicPlan,
    ReceivedPlan,
    SharedWith,
)
from montaro_api.modules.plans.service import to_plan, to_summary
from montaro_api.modules.routing.schemas import LineStringGeometry, Waypoint

MAX_SHARES = 50
MAX_LINK_DAYS = 30
MIN_QUERY = 3
MAX_PEOPLE = 8


def _not_found() -> AppError:
    return AppError("not_found", 404, "Plan not found.")


def new_token() -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def link_url(token: str) -> str:
    return f"{get_settings().web_url.rstrip('/')}/plan/shared/{token}"


async def _own(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> Document:
    doc = await db[PLANS].find_one({"_id": plan_id, "user_id": user_id})
    if doc is None:
        raise _not_found()
    return doc


def _person(user: Document) -> PersonOut:
    return PersonOut(id=user["_id"], display_name=user["display_name"], avatar=user.get("avatar"))


def _active(user: Document | None) -> bool:
    if user is None or user.get("deleted_at"):
        return False
    banned = user.get("banned_until")
    return not (banned and banned > m.now())


# --- accounts of the app -----------------------------------------------------------------------


async def find_people(db: Database, me: uuid.UUID, query: str) -> list[PersonOut]:
    """Accounts to share with. An e-mail must match exactly (so the list cannot be used to
    discover addresses); a name matches by its beginning. Only name and avatar are returned."""
    text = query.strip()
    if len(text) < MIN_QUERY:
        raise AppError(
            "validation_error",
            422,
            "The request is not valid.",
            {"fields": [{"field": "q", "issue": "too_short"}]},
        )
    if "@" in text:
        match: Document = {"email_lower": text.lower()}
    else:
        match = {"display_name": {"$regex": f"^{re.escape(text)}", "$options": "i"}}
    rows = [
        u
        async for u in db[m.USERS]
        .find({**match, "_id": {"$ne": me}, "deleted_at": None})
        .limit(MAX_PEOPLE * 2)
    ]
    return [_person(u) for u in rows if _active(u)][:MAX_PEOPLE]


async def shared_with(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> SharedWith:
    plan = await _own(db, user_id, plan_id)
    shares = [s async for s in db[PLAN_SHARES].find({"plan_id": plan_id}).sort("created_at", 1)]
    users = {
        u["_id"]: u
        async for u in db[m.USERS].find({"_id": {"$in": [s["recipient_id"] for s in shares]}})
    }
    people = [_person(users[s["recipient_id"]]) for s in shares if s["recipient_id"] in users]
    return SharedWith(people=people, link=_link_status(plan))


async def share_with(
    db: Database, user_id: uuid.UUID, plan_id: uuid.UUID, recipient_id: uuid.UUID
) -> SharedWith:
    plan = await _own(db, user_id, plan_id)
    if recipient_id == user_id:
        raise AppError("invalid_recipient", 422, "A plan cannot be shared with yourself.")
    recipient = await db[m.USERS].find_one({"_id": recipient_id})
    if not _active(recipient):
        raise AppError("not_found", 404, "Account not found.")
    if await db[PLAN_SHARES].count_documents({"plan_id": plan_id}) >= MAX_SHARES:
        raise AppError(
            "share_limit_reached",
            422,
            f"A plan can be shared with at most {MAX_SHARES} accounts.",
            {"limit": MAX_SHARES},
        )
    result = await db[PLAN_SHARES].update_one(
        {"plan_id": plan_id, "recipient_id": recipient_id},
        {
            "$setOnInsert": {
                "_id": uuid.uuid4(),
                "owner_id": user_id,
                "created_at": m.now(),
            }
        },
        upsert=True,
    )
    if result.upserted_id is not None:
        await _notify(db, user_id, recipient_id, plan)
    return await shared_with(db, user_id, plan_id)


@in_background
async def _notify(
    db: Database, owner_id: uuid.UUID, recipient_id: uuid.UUID, plan: Document
) -> None:
    from montaro_api.modules.notifications.service import notify  # noqa: PLC0415

    owner = await db[m.USERS].find_one({"_id": owner_id}, {"display_name": 1})
    who = owner["display_name"] if owner else ""
    # Delivery problems are logged and never turn the share into an error: the plan is shared.
    await notify(
        db,
        recipient_id,
        "trip_plan_shared",
        title={"ro": "Un plan a fost trimis ție", "en": "A plan was shared with you"},
        body={
            "ro": f"{who} ți-a trimis planul „{plan['name']}”.",
            "en": f"{who} shared the plan “{plan['name']}” with you.",
        },
        url=f"/plan?plan={plan['_id']}",
    )


async def unshare(
    db: Database, user_id: uuid.UUID, plan_id: uuid.UUID, recipient_id: uuid.UUID
) -> None:
    await _own(db, user_id, plan_id)
    await db[PLAN_SHARES].delete_one({"plan_id": plan_id, "recipient_id": recipient_id})


async def received(db: Database, user_id: uuid.UUID) -> list[ReceivedPlan]:
    shares = [
        s
        async for s in db[PLAN_SHARES]
        .find({"recipient_id": user_id})
        .sort([("created_at", -1), ("_id", -1)])
        .limit(MAX_SHARES * 4)
    ]
    plans = {
        p["_id"]: p
        async for p in db[PLANS].find(
            {"_id": {"$in": [s["plan_id"] for s in shares]}}, {"waypoints": 0, "geometry": 0}
        )
    }
    owners = {
        u["_id"]: u
        async for u in db[m.USERS].find({"_id": {"$in": [s["owner_id"] for s in shares]}})
    }
    out: list[ReceivedPlan] = []
    for share in shares:
        plan = plans.get(share["plan_id"])
        if plan is None:
            continue
        owner = owners.get(share["owner_id"])
        out.append(
            ReceivedPlan(
                plan=to_summary(plan),
                from_user=_person(owner) if owner and _active(owner) else None,
                shared_at=share["created_at"],
            )
        )
    return out


async def leave(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> None:
    """The recipient removes a plan that was shared with them."""
    await db[PLAN_SHARES].delete_one({"plan_id": plan_id, "recipient_id": user_id})


# --- secret link -------------------------------------------------------------------------------


def _link_status(plan: Document) -> LinkOut:
    link = plan.get("share_link")
    if not link or link["expires_at"] <= m.now():
        return LinkOut(active=False, url=None, expires_at=None)
    return LinkOut(active=True, url=None, expires_at=link["expires_at"])


async def start_link(
    db: Database, user_id: uuid.UUID, plan_id: uuid.UUID, days: int, now: datetime | None = None
) -> LinkOut:
    """Starts a new link (an older one stops working). The token is returned only here: the
    server keeps its hash and cannot show it again."""
    await _own(db, user_id, plan_id)
    stamp = now or m.now()
    token = new_token()
    expires = stamp + timedelta(days=days)
    await db[PLANS].update_one(
        {"_id": plan_id},
        {
            "$set": {
                "share_link": {
                    "token_hash": token_hash(token),
                    "created_at": stamp,
                    "expires_at": expires,
                }
            }
        },
    )
    return LinkOut(active=True, url=link_url(token), expires_at=expires)


async def stop_link(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> None:
    await _own(db, user_id, plan_id)
    await db[PLANS].update_one({"_id": plan_id}, {"$unset": {"share_link": ""}})


async def public_plan(db: Database, token: str, now: datetime | None = None) -> PublicPlan:
    """The plan behind a link. Unknown, stopped and expired links are all the same 404."""
    stamp = now or m.now()
    doc = await db[PLANS].find_one({"share_link.token_hash": token_hash(token)})
    if doc is None or doc["share_link"]["expires_at"] <= stamp:
        raise _not_found()
    plan = to_plan(doc)
    return PublicPlan(
        name=plan.name,
        description=plan.description,
        profile=plan.profile,
        activity=plan.activity,
        stats=plan.stats,
        waypoints=[Waypoint(lon=w.lon, lat=w.lat) for w in plan.waypoints],
        geometry=LineStringGeometry(coordinates=plan.geometry.coordinates),
        created_at=plan.created_at,
        updated_at=plan.updated_at,
        expires_at=doc["share_link"]["expires_at"],
    )

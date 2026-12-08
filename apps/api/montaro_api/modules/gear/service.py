"""Gear recommendations, packing lists and the gear inventory of a user.

The context of a recommendation (duration, altitude, descent, activity, where the route starts)
comes from a public trail or from a plan of the logged-in user; a plan of someone else is a
`404`, even if it is shared by link. The forecast is optional: when it cannot be had (date out
of range, provider failure, provider not configured) the answer says `forecast_available: false`
and the weather rules are replaced by `forecast_unavailable`. Missing data is never invented.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from montaro_geo.sun import sun_times  # type: ignore[import-untyped,unused-ignore]
from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.text import normalize
from montaro_api.modules.gear import rules
from montaro_api.modules.gear.rules import GearInputs, WeatherFacts
from montaro_api.modules.gear.schema import GEAR_EXPIRY_NOTIFICATIONS, GEAR_INVENTORY, GEAR_LISTS
from montaro_api.modules.gear.schemas import (
    FromRecommendations,
    GearList,
    GearListCreate,
    GearListItem,
    GearListItemIn,
    GearListPatch,
    InventoryCreate,
    InventoryItem,
    InventoryPatch,
    RecommendationInputs,
    Recommendations,
    RecommendedItem,
)
from montaro_api.modules.gear.schemas import Reason as ReasonOut
from montaro_api.modules.plans.schema import PLANS
from montaro_api.modules.trails.service import get_active_trail_by_slug
from montaro_api.modules.weather import router as weather_router
from montaro_api.modules.weather import service as weather_service
from montaro_api.modules.weather import trail_service
from montaro_api.modules.weather.models import Forecast
from montaro_api.modules.weather.providers import RO_TZ
from montaro_api.modules.weather.settings import get_weather_settings

MAX_LISTS = 50
MAX_INVENTORY = 500
MAX_LIST_ITEMS = 200


def _now() -> datetime:
    """Now at millisecond precision, which is what MongoDB stores."""
    stamp = m.now()
    return stamp.replace(microsecond=stamp.microsecond // 1000 * 1000)


def _not_found(what: str) -> AppError:
    return AppError("not_found", 404, f"{what} not found.")


def _limit_reached(what: str, limit: int) -> AppError:
    return AppError("limit_reached", 422, f"You can keep at most {limit} {what}.", {"limit": limit})


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )


# --- recommendations ---


@dataclass(frozen=True)
class Context:
    """What is known about the route: nothing here is guessed."""

    duration_s: int | None
    max_ele_m: float | None
    descent_m: float | None
    activity: str | None
    # Longitude, latitude and elevation of the point whose forecast is used and where the sun is
    # computed; `None` when the route has no geometry.
    forecast_point: tuple[float, float, float | None] | None
    start: tuple[float, float] | None
    trail_id: uuid.UUID | None = None
    plan_id: uuid.UUID | None = None


async def trail_context(db: Database, slug: str) -> Context:
    trail = await get_active_trail_by_slug(db, slug)
    points = trail_service.key_points(trail, await trail_service.load_profile(db, trail))
    chosen = next((p for p in points if p.kind == "highest"), points[0] if points else None)
    return Context(
        duration_s=trail.get("duration_s"),
        max_ele_m=trail.get("max_ele_m"),
        descent_m=trail.get("descent_m"),
        activity=trail.get("activity"),
        forecast_point=None if chosen is None else (chosen.lon, chosen.lat, chosen.ele_m),
        start=None if not points else (points[0].lon, points[0].lat),
        trail_id=trail["_id"],
    )


async def owned_plan(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> Document:
    plan = await db[PLANS].find_one({"_id": plan_id, "user_id": user_id})
    if plan is None:
        raise _not_found("Plan")
    return plan


async def plan_context(db: Database, user_id: uuid.UUID, plan_id: uuid.UUID) -> Context:
    plan = await owned_plan(db, user_id, plan_id)
    stats = plan["stats"]
    coordinates: list[list[float]] = plan["geometry"]["coordinates"]
    start = (coordinates[0][0], coordinates[0][1]) if coordinates else None
    point = None
    if coordinates:
        with_ele = [c for c in coordinates if len(c) == 3]
        top = max(with_ele, key=lambda c: c[2]) if with_ele else None
        point = (top[0], top[1], top[2]) if top else (coordinates[0][0], coordinates[0][1], None)
    return Context(
        duration_s=stats["duration_s"],
        max_ele_m=stats["max_ele_m"],
        descent_m=stats["descent_m"],
        activity=plan["profile"],
        forecast_point=point,
        start=start,
        plan_id=plan_id,
    )


def _window_hours(day: date, duration_s: int | None) -> tuple[datetime, datetime]:
    """The part of the day that is spent on the route: departure to the estimated finish."""
    departure = datetime.combine(day, rules.DEPARTURE, tzinfo=RO_TZ)
    if duration_s is None:
        return departure, datetime.combine(day + timedelta(days=1), datetime.min.time(), RO_TZ)
    return departure, departure + timedelta(seconds=duration_s * rules.DURATION_MARGIN)


def weather_facts_of(forecast: Forecast, day: date, duration_s: int | None) -> WeatherFacts | None:
    """The values the rules need, or `None` when the forecast has none of them."""
    begin, end = _window_hours(day, duration_s)
    hours = [h for h in forecast.hourly if begin <= h.time.astimezone(RO_TZ) <= end]
    # The estimated finish may fall between two hourly samples: keep the hour that covers it.
    hours = hours or [h for h in forecast.hourly if h.time.astimezone(RO_TZ).date() == day]
    daily = next((d for d in forecast.daily if d.date == day), None)

    def known(values: list[float | None]) -> list[float]:
        return [v for v in values if v is not None]

    temps = known([h.temperature_c for h in hours])
    apparent = known([h.apparent_temperature_c for h in hours]) or temps
    probabilities = known([h.precipitation_probability_pct for h in hours])
    amounts = known([h.precipitation_mm for h in hours])
    max_temp = daily.temperature_max_c if daily and daily.temperature_max_c is not None else None
    min_temp = daily.temperature_min_c if daily and daily.temperature_min_c is not None else None
    facts = WeatherFacts(
        max_temp_c=max_temp if max_temp is not None else (max(temps) if temps else None),
        min_temp_c=min_temp if min_temp is not None else (min(temps) if temps else None),
        feels_like_c=min(apparent) if apparent else None,
        precip_prob_pct=max(probabilities) if probabilities else None,
        precip_mm=(
            round(sum(amounts), 1)
            if amounts
            else (daily.precipitation_sum_mm if daily is not None else None)
        ),
    )
    return facts if any(v is not None for v in vars(facts).values()) else None


async def forecast_facts(
    redis: Redis, context: Context, day: date, now: datetime
) -> WeatherFacts | None:
    """The forecast values at the highest point (or the start), or `None` if there is no usable
    forecast for any reason."""
    if context.forecast_point is None:
        return None
    lon, lat, ele_m = context.forecast_point
    try:
        trail_service.check_date(day, now)
        provider = weather_router.weather_provider()
        result = await weather_service.get_forecast(
            redis,
            provider,
            lat=lat,
            lon=lon,
            ele_m=ele_m,
            day=day,
            daily_limit=get_weather_settings().daily_limit,
            now=now,
        )
    except AppError:
        return None
    return weather_facts_of(result.forecast, day, context.duration_s)


def sunset_at(context: Context, day: date) -> datetime | None:
    if context.start is None:
        return None
    sunset: datetime | None = sun_times(day, context.start[1], context.start[0]).sunset
    return sunset


async def recommend(  # noqa: PLR0913 - one argument per documented parameter
    redis: Redis,
    context: Context,
    day: date,
    *,
    with_kids: bool,
    with_dog: bool,
    now: datetime | None = None,
) -> Recommendations:
    inputs = GearInputs(
        day=day,
        duration_s=context.duration_s,
        max_ele_m=context.max_ele_m,
        descent_m=context.descent_m,
        activity=context.activity,
        with_kids=with_kids,
        with_dog=with_dog,
        weather=await forecast_facts(redis, context, day, now or datetime.now(UTC)),
        sunset=sunset_at(context, day),
    )
    evaluation = rules.evaluate(inputs)
    facts = evaluation.facts
    return Recommendations(
        items=[
            RecommendedItem(
                item_key=r.item_key,
                category=r.category,  # type: ignore[arg-type]
                reasons=[ReasonOut(code=x.code, params=x.params) for x in r.reasons],
            )
            for r in evaluation.items
        ],
        inputs=RecommendationInputs(
            duration_s=context.duration_s,
            max_ele_m=facts["max_ele_m"],
            descent_m=facts["descent_m"],
            activity=context.activity,
            season=inputs.season,  # type: ignore[arg-type]
            forecast_available=facts["forecast_available"],
        ),
        rules_version=evaluation.rules_version,
    )


# --- inventory ---


def _iso_date(value: date | None) -> str | None:
    return None if value is None else value.isoformat()


def to_inventory_item(doc: Document) -> InventoryItem:
    return InventoryItem(
        id=doc["_id"],
        name=doc["name"],
        category=doc["category"],
        weight_g=doc["weight_g"],
        notes=doc["notes"],
        expires_on=None if doc["expires_on"] is None else date.fromisoformat(doc["expires_on"]),
    )


async def list_inventory(db: Database, user_id: uuid.UUID) -> list[InventoryItem]:
    rows = db[GEAR_INVENTORY].find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)])
    return [to_inventory_item(r) async for r in rows]


async def create_inventory_item(
    db: Database, user_id: uuid.UUID, payload: InventoryCreate
) -> InventoryItem:
    if await db[GEAR_INVENTORY].count_documents({"user_id": user_id}) >= MAX_INVENTORY:
        raise _limit_reached("items in the inventory", MAX_INVENTORY)
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": payload.name,
        "category": payload.category,
        "weight_g": payload.weight_g,
        "notes": payload.notes,
        "expires_on": _iso_date(payload.expires_on),
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[GEAR_INVENTORY].insert_one(doc)
    return to_inventory_item(doc)


async def update_inventory_item(
    db: Database, user_id: uuid.UUID, item_id: uuid.UUID, patch: InventoryPatch
) -> InventoryItem:
    doc = await db[GEAR_INVENTORY].find_one({"_id": item_id, "user_id": user_id})
    if doc is None:
        raise _not_found("Inventory item")
    changes: dict[str, Any] = {
        field: getattr(patch, field)
        for field in ("name", "category", "weight_g", "notes")
        if field in patch.model_fields_set
    }
    if "expires_on" in patch.model_fields_set:
        changes["expires_on"] = _iso_date(patch.expires_on)
    if changes:
        changes = {**changes, "updated_at": _now()}
        await db[GEAR_INVENTORY].update_one({"_id": item_id}, {"$set": changes})
        doc.update(changes)
    return to_inventory_item(doc)


async def delete_inventory_item(db: Database, user_id: uuid.UUID, item_id: uuid.UUID) -> None:
    result = await db[GEAR_INVENTORY].delete_one({"_id": item_id, "user_id": user_id})
    if result.deleted_count == 0:
        raise _not_found("Inventory item")
    await db[GEAR_EXPIRY_NOTIFICATIONS].delete_many({"user_id": user_id, "item_id": item_id})
    # The list items keep their name and weight, but no longer point at the deleted item.
    await db[GEAR_LISTS].update_many(
        {"user_id": user_id, "items.inventory_item_id": item_id},
        {"$set": {"items.$[x].inventory_item_id": None}},
        array_filters=[{"x.inventory_item_id": item_id}],
    )


# --- packing lists ---


def to_list(doc: Document) -> GearList:
    items = [GearListItem(**i) for i in doc["items"]]
    known = [i.weight_g for i in items if i.weight_g is not None]
    return GearList(
        id=doc["_id"],
        name=doc["name"],
        trail_id=doc["trail_id"],
        plan_id=doc["plan_id"],
        items=items,
        total_weight_g=sum(known) if known else None,
        unknown_weight_count=len(items) - len(known),
    )


async def _build_items(
    db: Database, user_id: uuid.UUID, items: list[GearListItemIn]
) -> list[Document]:
    if len(items) > MAX_LIST_ITEMS:
        raise _limit_reached("items on a list", MAX_LIST_ITEMS)
    seen: set[uuid.UUID] = set()
    for item in items:
        if item.id is not None:
            if item.id in seen:
                raise _invalid("items", "duplicate_id")
            seen.add(item.id)
    wanted = {i.inventory_item_id for i in items if i.inventory_item_id is not None}
    owned = {
        r["_id"]: r
        async for r in db[GEAR_INVENTORY].find({"_id": {"$in": list(wanted)}, "user_id": user_id})
    }
    if wanted - owned.keys():
        raise _invalid("items", "unknown_inventory_item")
    built: list[Document] = []
    for item in items:
        source = owned.get(item.inventory_item_id) if item.inventory_item_id else None
        weight = item.weight_g
        if "weight_g" not in item.model_fields_set and source is not None:
            weight = source["weight_g"]
        built.append(
            {
                "id": item.id or uuid.uuid4(),
                "name": item.name or (source["name"] if source else ""),
                "checked": item.checked,
                "inventory_item_id": item.inventory_item_id,
                "weight_g": weight,
            }
        )
    return built


async def _insert_list(
    db: Database,
    user_id: uuid.UUID,
    name: str,
    trail_id: uuid.UUID | None,
    plan_id: uuid.UUID | None,
    items: list[Document],
) -> GearList:
    if await db[GEAR_LISTS].count_documents({"user_id": user_id}) >= MAX_LISTS:
        raise _limit_reached("packing lists", MAX_LISTS)
    stamp = _now()
    doc: Document = {
        "_id": uuid.uuid4(),
        "user_id": user_id,
        "name": name,
        "trail_id": trail_id,
        "plan_id": plan_id,
        "items": items,
        "created_at": stamp,
        "updated_at": stamp,
    }
    await db[GEAR_LISTS].insert_one(doc)
    return to_list(doc)


async def _trail_id_of(db: Database, trail_id: uuid.UUID | None) -> uuid.UUID | None:
    if trail_id is not None and await db[m.TRAILS].find_one({"_id": trail_id}, {"_id": 1}) is None:
        raise _not_found("Trail")
    return trail_id


async def create_list(db: Database, user_id: uuid.UUID, payload: GearListCreate) -> GearList:
    if payload.trail_id is not None and payload.plan_id is not None:
        raise _invalid("plan_id", "only_one_of_trail_id_and_plan_id")
    trail_id = await _trail_id_of(db, payload.trail_id)
    if payload.plan_id is not None:
        await owned_plan(db, user_id, payload.plan_id)
    items = await _build_items(db, user_id, payload.items)
    return await _insert_list(db, user_id, payload.name, trail_id, payload.plan_id, items)


async def create_list_from_recommendations(  # noqa: PLR0913 - the context and the request
    db: Database,
    user_id: uuid.UUID,
    context: Context,
    recommendations: Recommendations,
    name: str,
    locale: str,
) -> GearList:
    # Recommended items the user already owns link to their inventory, matched by normalized name.
    owned: dict[str, Document] = {}
    async for doc in (
        db[GEAR_INVENTORY].find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)])
    ):
        owned.setdefault(normalize(doc["name"]), doc)
    items = []
    for r in recommendations.items:
        item_name = rules.item_names(r.item_key)[locale]
        match = owned.get(normalize(item_name))
        items.append(
            {
                "id": uuid.uuid4(),
                "name": item_name,
                "checked": False,
                "inventory_item_id": match["_id"] if match else None,
                "weight_g": match.get("weight_g") if match else None,
            },
        )
    return await _insert_list(db, user_id, name, context.trail_id, context.plan_id, items)


async def list_lists(db: Database, user_id: uuid.UUID) -> list[GearList]:
    rows = db[GEAR_LISTS].find({"user_id": user_id}).sort([("created_at", -1), ("_id", -1)])
    return [to_list(r) async for r in rows]


async def get_list(db: Database, user_id: uuid.UUID, list_id: uuid.UUID) -> GearList:
    doc = await db[GEAR_LISTS].find_one({"_id": list_id, "user_id": user_id})
    if doc is None:
        raise _not_found("List")
    return to_list(doc)


async def update_list(
    db: Database, user_id: uuid.UUID, list_id: uuid.UUID, patch: GearListPatch
) -> GearList:
    doc = await db[GEAR_LISTS].find_one({"_id": list_id, "user_id": user_id})
    if doc is None:
        raise _not_found("List")
    changes: dict[str, Any] = {}
    if "name" in patch.model_fields_set:
        changes["name"] = patch.name
    if "items" in patch.model_fields_set and patch.items is not None:
        changes["items"] = await _build_items(db, user_id, patch.items)
    if changes:
        changes["updated_at"] = _now()
        await db[GEAR_LISTS].update_one({"_id": list_id}, {"$set": changes})
        doc.update(changes)
    return to_list(doc)


async def delete_list(db: Database, user_id: uuid.UUID, list_id: uuid.UUID) -> None:
    result = await db[GEAR_LISTS].delete_one({"_id": list_id, "user_id": user_id})
    if result.deleted_count == 0:
        raise _not_found("List")


__all__ = [
    "Context",
    "FromRecommendations",
    "plan_context",
    "recommend",
    "trail_context",
]

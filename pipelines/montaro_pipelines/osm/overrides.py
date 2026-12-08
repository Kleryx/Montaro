"""Corecturile locale ale traseelor, aplicate după fiecare import OSM (issue #193, pasul 70).

Traducere din SQL în MongoDB: în loc de `UPDATE trails ... FROM trail_overrides`, corecturile
active se citesc o dată din `trail_overrides`, se combină în Python cu starea traseului (documentul
din baza de date plus scrierile puse în coadă de pașii 30-60) și rezultă `UpdateOne` în coadă.

Reguli:
- valoarea originală din OSM se păstrează în `tags.osm_original.<câmp>` înainte de prima
  suprascriere; un câmp care are valoare originală, dar nu mai are corectură, revine la original;
- `hidden` -> `status` (`hidden`/`active`), niciodată pe trasee retrase;
- `direction_reversed` e sensul dorit; dacă diferă de `osm_direction_reversed`, geometria
  (părțile și punctele) se inversează, capetele se schimbă, `direction_confidence = "high"`;
- `geometry_hash` rămâne cel din OSM (altfel fiecare import ar vedea o schimbare de geometrie);
- dacă `geometry_hash` diferă de `geometry_hash_at_creation` (păstrat pe corectură), corectura se
  aplică în continuare, dar devine `needs_review`.

Limitări: `trail_way_members` și `trail_pois.distance_along_m` rămân în ordinea OSM.
"""

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any

import montaro_api.core.models as m
from pymongo import InsertOne, UpdateOne
from pymongo.database import Database

Document = dict[str, Any]

#: Câmpurile copiate direct pe traseu.
SIMPLE_FIELDS = ("name", "description", "from_name", "to_name", "website", "sac_scale_max")
_ORIGINAL = "osm_original"
_ACTIVE_STATUSES = ("active", "needs_review")


@dataclass(slots=True)
class TrailChange:
    """Rezultatul pentru un traseu."""

    trail_id: uuid.UUID
    #: Câmpuri pentru `$set` (chei cu punct permise).
    set_fields: Document = field(default_factory=dict)
    unset_fields: list[str] = field(default_factory=list)
    direction_changed: bool = False
    needs_review: list[uuid.UUID] = field(default_factory=list)
    #: `(câmp, motiv)` pentru corecturile ignorate.
    invalid: list[tuple[str, str]] = field(default_factory=list)

    @property
    def empty(self) -> bool:
        return not (self.set_fields or self.unset_fields or self.needs_review)


def reverse_geometry(coordinates: Sequence[Sequence[Sequence[float]]]) -> list[list[list[float]]]:
    """Inversează ordinea părților și a punctelor dintr-un `MultiLineString`."""
    return [[list(point) for point in reversed(part)] for part in reversed(coordinates)]


def _valid(field_name: str, value: Any) -> str | None:
    """Motivul pentru care o valoare nu e acceptată, sau `None`."""
    if field_name in ("hidden", "direction_reversed"):
        return None if isinstance(value, bool) else "expected_bool"
    if field_name == "sac_scale_max":
        return None if value is None or value in m.SAC_SCALES else "unknown_sac_scale"
    return None if value is None or isinstance(value, str) else "expected_string"


def compute_changes(
    trail: Document,
    overrides: Iterable[Document],
    *,
    stored_original: Document | None = None,
) -> TrailChange:
    """Ce trebuie scris pe `trail` ca să reflecte `overrides` (idempotent).

    `trail` e starea curentă. Dacă traseul tocmai a fost încărcat din OSM (importul înlocuiește
    `tags`), `stored_original` e `tags.osm_original` din baza de date: se folosește doar pentru
    `hidden`, singurul câmp pe care importul nu-l reîncarcă din OSM.
    """
    change = TrailChange(trail["_id"])
    if trail.get("status") == "retired":
        return change
    fresh = stored_original is not None
    current_original: Document = dict(
        stored_original if fresh else (trail.get("tags") or {}).get(_ORIGINAL) or {}
    )
    original: Document = (
        {k: v for k, v in current_original.items() if k == "hidden"} if fresh else current_original
    )
    new_original = dict(original)
    by_field = {o["field"]: o for o in overrides}

    for name in SIMPLE_FIELDS:
        if name in by_field:
            value = by_field[name]["value"]
            reason = _valid(name, value)
            if reason:
                change.invalid.append((name, reason))
                continue
            new_original.setdefault(name, trail.get(name))
            if trail.get(name) != value:
                change.set_fields[name] = value
        elif name in original:
            change.set_fields[name] = original[name]
            del new_original[name]

    status = trail.get("status")
    if "hidden" in by_field:
        value = by_field["hidden"]["value"]
        reason = _valid("hidden", value)
        if reason:
            change.invalid.append(("hidden", reason))
        else:
            new_original.setdefault("hidden", False if fresh else status == "hidden")
            wanted = "hidden" if value else "active"
            if status != wanted:
                change.set_fields["status"] = wanted
    elif "hidden" in original:
        wanted = "hidden" if original["hidden"] else "active"
        if status != wanted:
            change.set_fields["status"] = wanted
        del new_original["hidden"]

    reversed_now = bool(trail.get("osm_direction_reversed"))
    target: bool | None = None
    confidence: str | None = None
    if "direction_reversed" in by_field:
        value = by_field["direction_reversed"]["value"]
        reason = _valid("direction_reversed", value)
        if reason:
            change.invalid.append(("direction_reversed", reason))
        else:
            target, confidence = value, "high"
            new_original.setdefault("direction_reversed", reversed_now)
            new_original.setdefault("direction_confidence", trail.get("direction_confidence"))
    elif "direction_reversed" in original:
        target = bool(original["direction_reversed"])
        confidence = original.get("direction_confidence") or "unknown"
        del new_original["direction_reversed"]
        new_original.pop("direction_confidence", None)
    if target is not None and confidence is not None:
        if target != reversed_now:
            geom = trail.get("geom") or {}
            parts = geom.get("coordinates") or []
            if parts:
                change.set_fields["geom"] = {
                    "type": "MultiLineString",
                    "coordinates": reverse_geometry(parts),
                }
                change.set_fields["start_point"] = trail.get("end_point")
                change.set_fields["end_point"] = trail.get("start_point")
            change.set_fields["osm_direction_reversed"] = target
            change.direction_changed = True
        if trail.get("direction_confidence") != confidence:
            change.set_fields["direction_confidence"] = confidence

    if new_original:
        change.set_fields[f"tags.{_ORIGINAL}"] = new_original
    elif current_original or (trail.get("tags") or {}).get(_ORIGINAL) is not None:
        change.unset_fields.append(f"tags.{_ORIGINAL}")

    for override in by_field.values():
        created = override.get("geometry_hash_at_creation")
        if (
            created is not None
            and created != trail.get("geometry_hash")
            and override.get("status") != "needs_review"
        ):
            change.needs_review.append(override["_id"])
    return change


def _trail_update(change: TrailChange) -> UpdateOne | None:
    if not (change.set_fields or change.unset_fields):
        return None
    update: Document = {"$set": m.touch(change.set_fields)}
    if change.unset_fields:
        update["$unset"] = {key: "" for key in change.unset_fields}
    return UpdateOne({"_id": change.trail_id}, update)


def _override_ops(change: TrailChange) -> list[UpdateOne]:
    return [
        UpdateOne({"_id": oid}, {"$set": m.touch({"status": "needs_review"})})
        for oid in change.needs_review
    ]


def _active_overrides(db: Database[Document], trail_ids: list[uuid.UUID] | None) -> dict[Any, list[Document]]:
    query: Document = {"status": {"$in": list(_ACTIVE_STATUSES)}}
    if trail_ids is not None:
        query["trail_id"] = {"$in": trail_ids}
    grouped: dict[Any, list[Document]] = {}
    for doc in db[m.TRAIL_OVERRIDES].find(query):
        grouped.setdefault(doc["trail_id"], []).append(doc)
    return grouped


def apply_trail_overrides(db: Database[Document], trail_id: uuid.UUID) -> TrailChange:
    """Aplică imediat corecturile unui singur traseu (folosită și de API, #245).

    Idempotentă; repune valoarea OSM pentru câmpurile care nu mai au corectură.
    """
    trail = db[m.TRAILS].find_one({"_id": trail_id})
    if trail is None:
        raise LookupError(f"trail {trail_id} not found")
    overrides = _active_overrides(db, [trail_id]).get(trail_id, [])
    change = compute_changes(trail, overrides)
    update = _trail_update(change)
    if update is not None:
        db[m.TRAILS].update_one(update._filter, update._doc)  # noqa: SLF001
    for op in _override_ops(change):
        db[m.TRAIL_OVERRIDES].update_one(op._filter, op._doc)  # noqa: SLF001
    return change


def queued_trail_fields(writes: Iterable[tuple[str, Sequence[Any]]]) -> dict[uuid.UUID, Document]:
    """Câmpurile scrise pe trasee de operațiile din coadă, în ordinea lor (`_id` -> câmpuri)."""
    merged: dict[uuid.UUID, Document] = {}
    for collection, ops in writes:
        if collection != m.TRAILS:
            continue
        for op in ops:
            if isinstance(op, InsertOne):
                doc: Document = op._doc  # noqa: SLF001 - nu există alt acces la coadă
                merged.setdefault(doc["_id"], {}).update(doc)
            elif isinstance(op, UpdateOne):
                trail_id = op._filter.get("_id")  # noqa: SLF001
                update: Document = op._doc  # noqa: SLF001
                if trail_id is not None:
                    merged.setdefault(trail_id, {}).update(update.get("$set", {}))
    return merged


@dataclass(slots=True)
class OverridesPlan:
    writes: list[tuple[str, list[UpdateOne]]] = field(default_factory=list)
    stats: dict[str, int] = field(default_factory=dict)
    #: `(trail_id, osm_id, motiv)` pentru raport.
    needs_review: list[tuple[uuid.UUID, int | None]] = field(default_factory=list)
    invalid: list[tuple[uuid.UUID, str, str]] = field(default_factory=list)
    direction_changed: list[uuid.UUID] = field(default_factory=list)


def plan_overrides(
    db: Database[Document], queued_writes: Iterable[tuple[str, Sequence[Any]]]
) -> OverridesPlan:
    """Planifică corecturile peste starea traseelor după pașii de încărcare."""
    plan = OverridesPlan()
    overrides = _active_overrides(db, None)
    queued = queued_trail_fields(queued_writes)
    # Trasee ascunse de o corectură, ale căror corecturi au dispărut: revin la `active`.
    orphans = {
        doc["_id"]: doc
        for doc in db[m.TRAILS].find({f"tags.{_ORIGINAL}.hidden": {"$exists": True}}, {"tags": 1})
        if doc["_id"] not in overrides
    }
    ids = list(overrides) + list(orphans)
    stored = {doc["_id"]: doc for doc in db[m.TRAILS].find({"_id": {"$in": ids}})}
    trail_ops: list[UpdateOne] = []
    override_ops: list[UpdateOne] = []
    for trail_id in ids:
        base = stored.get(trail_id)
        if base is None:
            continue
        trail = {**base, **queued.get(trail_id, {})}
        stored_original = (base.get("tags") or {}).get(_ORIGINAL) or {}
        change = compute_changes(
            trail, overrides.get(trail_id, []), stored_original=dict(stored_original)
        )
        for name, reason in change.invalid:
            plan.invalid.append((trail_id, name, reason))
        if change.needs_review:
            plan.needs_review.append((trail_id, trail.get("osm_id")))
        if change.direction_changed:
            plan.direction_changed.append(trail_id)
        update = _trail_update(change)
        if update is not None:
            trail_ops.append(update)
        override_ops += _override_ops(change)
    if trail_ops:
        plan.writes.append((m.TRAILS, trail_ops))
    if override_ops:
        plan.writes.append((m.TRAIL_OVERRIDES, override_ops))
    plan.stats = {
        "overrides_trails": len(ids),
        "overrides_needs_review": len(plan.needs_review),
        "overrides_direction_reversed": len(plan.direction_changed),
        "overrides_invalid": len(plan.invalid),
    }
    return plan

"""Exact search for a question in words (#1023), without AI.

"Traseu ușor într-o zi în Bucegi, sub 10 km, cu apă pe drum" gives the area named in it and the
conditions written explicitly (difficulty, length, duration, water, hut, loop). They are filters,
not an order: the exact results meet all of them. When none does, trails from the same area are
returned apart, as close results, so nothing is presented as matching when it does not.

Only what is written is understood; nothing is guessed. A trail whose water is not known does not
pass the "water on the way" filter (the trail list only counts water it knows about).
"""

import re
import uuid
from dataclasses import dataclass, field
from typing import Any, Literal

from montaro_api.core.db import Database
from montaro_api.modules.ai_search.schemas import AiFilters, Chip
from montaro_api.modules.ai_search.service import (
    AREA_MIN_SCORE,
    PAGE_SIZE,
    chips_of,
    trail_filters,
)
from montaro_api.modules.search.service import find_massif, search
from montaro_api.modules.search.text import search_normalize
from montaro_api.modules.trails.schemas import TrailSummary
from montaro_api.modules.trails.service import list_trails, summaries

# "A day" is read as a trail done within one day of walking.
ONE_DAY_S = 10 * 3600
NUMBER = r"(\d+(?:[.,]\d+)?)"
AT_MOST = r"(?:sub|maxim|max|cel mult|pana la|mai putin de|under|up to|at most|less than|max\.)"
AT_LEAST = r"(?:peste|minim|min|cel putin|mai mult de|over|at least|more than)"
KM = r"(?:km|kilometri|kilometru|kilometers?|kilometres?)"
HOURS = r"(?:h|ore|ora|hours?|hrs?)"

LENGTH_MAX = re.compile(rf"\b{AT_MOST}\s*{NUMBER}\s*{KM}\b")
LENGTH_MIN = re.compile(rf"\b{AT_LEAST}\s*{NUMBER}\s*{KM}\b")
DURATION_MAX = re.compile(rf"\b{AT_MOST}\s*{NUMBER}\s*{HOURS}\b")
ONE_DAY = re.compile(r"\b(?:intr o zi|de o zi|o zi|one day|in a day|day hike|day trip)\b")
WATER = re.compile(r"\b(?:apa|izvor\w*|water|springs?)\b")
HUT = re.compile(r"\b(?:caban\w*|huts?)\b")
LOOP = re.compile(r"\b(?:circuit|bucla|loop|circular)\b")
EFFORT_WORDS = (
    (4, re.compile(r"\b(?:foarte (?:greu|grea|grele|dificil\w*|solicitant\w*)|very (?:hard|difficult|demanding))\b")),
    (1, re.compile(r"\b(?:usor|usoara|usoare|usori|easy)\b")),
    (2, re.compile(r"\b(?:mediu|medie|moderat\w*|medium|moderate)\b")),
    (3, re.compile(r"\b(?:greu|grea|grele|dificil\w*|solicitant\w*|hard|difficult|demanding|challenging)\b")),
)

# Words after which a place name usually comes, and words that are never part of a place name.
PLACE_CUES = frozenset(
    "in din prin la langa spre catre zona muntii masivul masivului parcul near around from".split()
)
NOT_PLACE = frozenset(
    """traseu trasee traseul tura ture drumetie drumetii usor usoara usoare mediu medie greu grea
    dificil solicitant o zi intr de cu fara si sau pe pentru un una sub peste km ore ora apa izvor
    drum cabana bucla circuit maxim minim cel mult putin the a an with without and or for trail
    trails hike hikes easy hard medium day water hut loop under over in din la prin""".split()
)
# Words that say what kind of place it is, not which one: never a name on their own.
GENERIC_PLACE = frozenset(
    "muntii muntele masivul masivului parcul parc natural national nationala rezervatia zona valea mountains mountain park national natural".split()
)
MAX_PLACE_WORDS = 3
MAX_CANDIDATES = 12


@dataclass
class Question:
    """What a question says: the filters understood and the place names to look up."""

    filters: dict[str, Any] = field(default_factory=dict)
    places: list[str] = field(default_factory=list)
    # The names written after "în", "din", "prin"...: clearly meant as a place.
    named: list[str] = field(default_factory=list)


def _number(text: str) -> float:
    return float(text.replace(",", "."))


def _efforts(normalized: str) -> list[int]:
    levels: set[int] = set()
    rest = normalized
    for level, pattern in EFFORT_WORDS:
        if pattern.search(rest):
            levels.add(level)
            # "foarte greu" is level 4 only, not also 3.
            rest = pattern.sub(" ", rest)
    return sorted(levels)


def _places(original: str) -> tuple[list[str], list[str]]:
    """Place names to look up: up to three words after a cue ("în Bucegi", "din Piatra
    Craiului"), and runs of capitalised words that do not start the sentence ("traseu Retezat").
    The first list is all candidates, the second only those written after a cue."""
    words = re.findall(r"[^\W\d_][^\s,.;:!?()]*", original)
    normal = [search_normalize(word) for word in words]
    found: list[str] = []
    named: list[str] = []

    def add(start: int, end: int, cue: bool) -> None:
        if normal[start] in NOT_PLACE:
            return
        for size in range(min(MAX_PLACE_WORDS, end - start), 0, -1):
            part = normal[start : start + size]
            if all(word in GENERIC_PLACE for word in part):
                continue
            phrase = " ".join(words[start : start + size])
            if phrase not in found:
                found.append(phrase)
        if cue:
            named.append(" ".join(words[start : min(end, start + MAX_PLACE_WORDS)]))

    for index, word in enumerate(normal):
        if word in PLACE_CUES and index + 1 < len(words):
            # Up to the next word that cannot be part of a name ("în Bucegi sub 10 km").
            end = index + 1
            while end < len(words) and end - index <= MAX_PLACE_WORDS and normal[end] not in NOT_PLACE:
                end += 1
            if end > index + 1:
                add(index + 1, end, cue=True)
    run: list[int] = []
    for index, word in enumerate(words):
        if index > 0 and word[:1].isupper() and normal[index] not in NOT_PLACE:
            run.append(index)
            continue
        if run:
            add(run[0], run[-1] + 1, cue=False)
            run = []
    if run:
        add(run[0], run[-1] + 1, cue=False)
    return found[:MAX_CANDIDATES], named


def parse_question(text: str) -> Question:
    """The conditions written in `text`, as the same filters the AI search uses."""
    normalized = search_normalize(text)
    raw: dict[str, Any] = {}
    if match := LENGTH_MAX.search(normalized):
        raw["length_max"] = _number(match.group(1)) * 1000
    if match := LENGTH_MIN.search(normalized):
        raw["length_min"] = _number(match.group(1)) * 1000
    if match := DURATION_MAX.search(normalized):
        raw["duration_max"] = _number(match.group(1)) * 3600
    elif ONE_DAY.search(normalized):
        raw["duration_max"] = ONE_DAY_S
    if efforts := _efforts(normalized):
        raw["effort"] = efforts
    if WATER.search(normalized):
        raw["has_water"] = True
    if HUT.search(normalized):
        raw["has_hut"] = True
    if LOOP.search(normalized):
        raw["loop"] = True
    filters = AiFilters.model_validate(raw).as_dict()
    places, named = _places(text)
    return Question(filters=filters, places=places, named=named)


async def find_area(db: Database, places: list[str]) -> tuple[uuid.UUID, str] | None:
    """The area named in the question: a massif first, then the best match among the other areas
    (parks, counties) when the match is confident."""
    if massif := await find_massif(db, places):
        return massif
    best: tuple[float, uuid.UUID, str] | None = None
    for place in places:
        # Only the words that name the place: "Munții Xyzw" must not match every "Munții …".
        name = " ".join(w for w in search_normalize(place).split() if w not in GENERIC_PLACE)
        if not name:
            continue
        hits = await search(db, name, ("area",), None, 1)
        if not hits or hits[0].score < AREA_MIN_SCORE:
            continue
        if best is None or hits[0].score > best[0]:
            best = (hits[0].score, hits[0].row["ref_id"], str(hits[0].row["name"]))
    return (best[1], best[2]) if best else None


@dataclass
class QuestionAnswer:
    understood: bool
    filters: dict[str, Any]
    chips: list[Chip]
    unsupported: list[str]
    items: list[TrailSummary]
    nearby: list[TrailSummary]
    # Why the close results are close: from the same area without the other conditions, or with
    # the conditions but from anywhere (the area named is not known).
    nearby_kind: Literal["same_area", "any_area"] | None = None


async def answer_question(db: Database, text: str, locale: str) -> QuestionAnswer:
    """The trails that meet everything the question asks; when none does, the trails of the same
    area as close results, apart."""
    question = parse_question(text)
    filters = dict(question.filters)
    unsupported: list[str] = []
    area = await find_area(db, question.places)
    area_id: uuid.UUID | None = None
    if area is not None:
        area_id, filters["area_name"] = area
        filters["area_id"] = str(area_id)
    elif question.named:
        # A place was named but no area matches it: say so, instead of passing results from the
        # whole country off as that place.
        unsupported.append(question.named[0])
    understood = area_id is not None or any(k != "activity" for k in question.filters)
    if not understood:
        return QuestionAnswer(False, filters, [], unsupported, [], [])

    page = await list_trails(db, trail_filters(filters, area_id), PAGE_SIZE, None)
    found = await summaries(db, page.trails, locale)
    chips = chips_of(filters)
    if unsupported:
        # The area named is not known: these trails meet the conditions but are not from that
        # area, so they are only close results.
        return QuestionAnswer(True, filters, chips, unsupported, [], found, "any_area" if found else None)
    nearby: list[TrailSummary] = []
    if not found and area_id is not None and len(question.filters) > 1:
        # Nothing meets every condition: the same area without the other conditions.
        same_area = {"activity": filters["activity"]}
        close = await list_trails(db, trail_filters(same_area, area_id), PAGE_SIZE, None)
        nearby = await summaries(db, close.trails, locale)
    return QuestionAnswer(
        True, filters, chips, unsupported, found, nearby, "same_area" if nearby else None
    )

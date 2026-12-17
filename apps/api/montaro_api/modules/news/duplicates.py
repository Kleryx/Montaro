"""Spotting news items that tell the same story (several sites, or Google News and the site itself).

Two items are the same story when they were published at most `WINDOW` apart and their titles
share most of their significant words (no diacritics, words of 3+ letters, common words left
out). In each group one item is kept: an item from the site itself before one from an
aggregator, then one with a summary, then the earliest. The others get `duplicate_of`.
Nothing is deleted, so a wrong match is undone by the next run.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta

from montaro_api.core.text import normalize

WINDOW = timedelta(days=4)
MIN_SHARED = 4  # words in common, at least
MIN_OVERLAP = 0.6  # shared words / words of the shorter title

STOPWORDS = frozenset(
    """
    care din dupa pentru este sunt fost fie fi lui lor unei unui sau iar dar mai cum cand unde
    cel cea cei cele acest aceasta aceste acesti asta ale ala alt alte doar inca deja tot toate
    toti foarte prin spre catre intre peste fara pana despre asupra sub sus jos nou noi noua
    avea are au avut fac face facut va vor fost poate pot putea zis spus anunta anuntat
    the and for with from that this
    """.split()
)


@dataclass(frozen=True)
class Candidate:
    id: object
    title: str
    sort_at: datetime
    from_aggregator: bool
    has_summary: bool


def words(title: str) -> frozenset[str]:
    text = normalize(title) or ""
    return frozenset(w for w in text.split() if len(w) >= 3 and w not in STOPWORDS)


def same_story(a: frozenset[str], b: frozenset[str]) -> bool:
    shared = len(a & b)
    shorter = min(len(a), len(b))
    return shorter > 0 and shared >= min(MIN_SHARED, shorter) and shared / shorter >= MIN_OVERLAP


def find_duplicates(items: Iterable[Candidate]) -> dict[object, object]:
    """Maps the id of every duplicate to the id of the kept item of its story."""
    ranked = sorted(
        items, key=lambda c: (c.from_aggregator, not c.has_summary, c.sort_at, str(c.id))
    )
    kept: list[tuple[Candidate, frozenset[str]]] = []
    duplicates: dict[object, object] = {}
    for item in ranked:
        item_words = words(item.title)
        match = next(
            (
                k
                for k, k_words in kept
                if abs(k.sort_at - item.sort_at) <= WINDOW and same_story(item_words, k_words)
            ),
            None,
        )
        if match is None:
            kept.append((item, item_words))
        else:
            duplicates[item.id] = match.id
    return duplicates

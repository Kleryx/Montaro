"""Topic of a Blogs article, from its title and feed summary (keywords, no AI).

The first category whose keywords appear wins, in the order of `CATEGORIES`: safety goes before
weather and winter (an avalanche article is a safety article; a blizzard warning is weather, not
winter), gear and nature before trails. No match: the
category stays null (shown as no category), it is never guessed.
"""

import re
import unicodedata

#: id -> word stems (lower case, no diacritics); a stem matches the start of a word.
CATEGORIES: dict[str, tuple[str, ...]] = {
    "safety": (
        "accident", "siguranta", "salvamont", "salvar", "salvat", "avalans", "risc", "pericol",
        "urgent", "ranit", "disparut", "blocat", "frig", "hipoterm", "reguli", "just culture",
        "urs", "protej", "reactiona", "ghid montan", "decedat", "gasit mort", "fara suflare",
        "recuperat", "ratacit", "epuizat",
    ),
    # weather warnings and forecasts for the mountains (ANM codes, wind, blizzard, frost)
    "weather": (
        "meteo", "anm", "cod galben", "cod portocaliu", "cod rosu", "viscol", "vant", "rafal",
        "polei", "gerul", "ger ", "furtun", "precipitat", "ploi ", "ploile", "ploaie",
        "lapovit", "temperatur", "grade celsius", "racire", "canicul", "vizibilitate",
        "vreme rea", "vreme severa", "vremea la munte", "vremea se", "vremii",
    ),
    "gear": (
        "echipament", "incaltar", "bocanc", "rucsac", "filtr", "aparat", "smartphone", "geaca",
        "haine", "imbracamint",
    ),
    "nature": (
        "zimbr", "animal", "faun", "flor", "apus", "rasarit", "apa", "padur", "natur", "pasari",
        "descult", "lup", "capre negre", "capra neagra", "biodiversit",
    ),
    "trails": (
        "traseu", "trasee", "creasta", "varf", "lac", "cascad", "pester", "cabana", "cabane",
        "drumeti", "tura", "ture", "obiectiv", "orientare",
    ),
    "winter": ("iarna", "zapad", "schi", "snowboard", "partie", "gheata", "inghet", "ninsor"),
    "community": (
        "adunare", "convocator", "examen", "comunicat", "memoriam", "ramas bun", "concurs",
        "race", "competit", "eveniment", "participar", "consiliu", "redirection", "festival",
        "alianta",
    ),
}

CATEGORY_IDS = tuple(CATEGORIES)


def _plain(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in folded if not unicodedata.combining(c))


def search_text(title: str, summary: str | None = None) -> str:
    """Title and summary in lower case without diacritics: what the page search looks in."""
    return " ".join(_plain(f"{title} {summary or ''}").split())


def search_words(query: str) -> list[str]:
    """The words of a search, folded like `search_text` (at most 8, empty ones dropped)."""
    return re.findall(r"\w+", _plain(query))[:8]


_PATTERNS = {
    category: re.compile(r"\b(?:" + "|".join(re.escape(_plain(s)) for s in stems) + ")")
    for category, stems in CATEGORIES.items()
}


def categorize(title: str, summary: str | None = None) -> str | None:
    """The category of an article; the title decides first, then the summary."""
    for text in (title, summary or ""):
        plain = _plain(text)
        for category, pattern in _PATTERNS.items():
            if pattern.search(plain):
                return category
    return None

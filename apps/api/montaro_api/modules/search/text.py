"""Search normalization and pg_trgm-compatible trigram similarity."""

import re

from montaro_api.core.text import normalize

# Letters NFKD does not decompose; the rest (ă, ș, ő, ü, é …) lose their marks in `normalize`.
_EXTRA = str.maketrans({"ß": "ss", "ø": "o", "Ø": "O", "ł": "l", "Ł": "L", "æ": "ae", "Æ": "AE"})
_WORD = re.compile(r"[a-z0-9]+")


def search_normalize(value: str | None) -> str:
    """Lower case, no diacritics; hyphens and punctuation become single spaces."""
    return normalize(value.translate(_EXTRA)) or "" if value else ""


def trigrams(normalized: str) -> set[str]:
    """Trigrams the way pg_trgm builds them: each word padded with two spaces before, one after."""
    result: set[str] = set()
    for word in _WORD.findall(normalized):
        padded = f"  {word} "
        result.update(padded[i : i + 3] for i in range(len(padded) - 2))
    return result


def similarity(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    common = len(a & b)
    return common / (len(a) + len(b) - common)


def word_similarity(query: str, text: str) -> float:
    """Best similarity between the query and any run of consecutive words of the text."""
    q = trigrams(query)
    words = _WORD.findall(text)
    best = 0.0
    for start in range(len(words)):
        for end in range(start + 1, len(words) + 1):
            best = max(best, similarity(q, trigrams(" ".join(words[start:end]))))
    return best

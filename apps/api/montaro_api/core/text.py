"""Text normalization for search: lower case, no diacritics, words separated by single spaces.

Same rules as the former SQL `montaro_normalize`; stored in `name_normalized` on write.
"""

import re
import unicodedata

_ROMANIAN = str.maketrans("șşțţăâîȘŞȚŢĂÂÎ", "ssttaaiSSTTAAI")
_NON_WORD = re.compile(r"[^a-z0-9]+")


def normalize(value: str | None) -> str | None:
    if value is None:
        return None
    decomposed = unicodedata.normalize("NFKD", value.translate(_ROMANIAN))
    ascii_only = "".join(c for c in decomposed if not unicodedata.combining(c))
    return _NON_WORD.sub(" ", ascii_only.lower()).strip()

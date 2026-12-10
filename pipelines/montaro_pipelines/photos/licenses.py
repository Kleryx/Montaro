"""Licences we accept for imported photos: CC0, public domain (PDM), CC BY and CC BY-SA.

Anything else (NC, ND, unclear, unknown) is refused: `parse` returns None.
"""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class License:
    code: str  # "cc0" | "pdm" | "by" | "by-sa"
    label: str
    url: str | None

    @property
    def attribution_required(self) -> bool:
        return self.code in ("by", "by-sa")


_CC_URL = re.compile(r"creativecommons\.org/(licenses|publicdomain)/([a-z-]+)(?:/(\d\.\d))?", re.I)
_VERSION = re.compile(r"^\d\.\d$")
_CC0_URL = "https://creativecommons.org/publicdomain/zero/1.0/"
_PDM_URL = "https://creativecommons.org/publicdomain/mark/1.0/"


def make(code: str, version: str | None = None) -> License | None:
    if code == "cc0":
        return License("cc0", "CC0 1.0", _CC0_URL)
    if code == "pdm":
        return License("pdm", "Public Domain Mark 1.0", _PDM_URL)
    if code in ("by", "by-sa"):
        label = f"CC {code.upper()}" + (f" {version}" if version else "")
        url = f"https://creativecommons.org/licenses/{code}/{version}/" if version else None
        return License(code, label, url)
    return None


def _from_url(url: str) -> tuple[bool, License | None]:
    """(recognised, licence): a Creative Commons URL that is not allowed gives (True, None)."""
    found = _CC_URL.search(url)
    if found is None:
        return False, None
    kind, slug, version = found.group(1).lower(), found.group(2).lower(), found.group(3)
    if kind == "publicdomain":
        return True, make({"zero": "cc0", "mark": "pdm"}.get(slug, ""))
    return True, make(slug, version) if slug in ("by", "by-sa") else None


def _from_name(name: str) -> License | None:
    text = name.strip().lower()
    tokens = [t for t in re.split(r"[\s_-]+", text) if t]
    if not tokens:
        return None
    if tokens[0] == "cc0" or tokens[:2] == ["cc", "zero"]:
        return make("cc0")
    if "public domain" in text or tokens[0] in ("pd", "pdm"):
        return make("pdm")
    if tokens[0] == "cc" and len(tokens) > 1 and tokens[1] == "by":
        rest = tokens[2:]
        if "nc" in rest or "nd" in rest:
            return None
        version = next((t for t in rest if _VERSION.match(t)), None)
        return make("by-sa" if "sa" in rest else "by", version)
    return None


def parse(name: str | None, url: str | None = None) -> License | None:
    """The accepted licence named by a short name and/or a licence URL, otherwise None."""
    if url:
        recognised, found = _from_url(url)
        if recognised:
            return found
    return _from_name(name) if name else None

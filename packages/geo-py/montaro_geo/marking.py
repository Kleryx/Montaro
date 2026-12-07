"""Romanian trail markings from OSM tags (`osmc:symbol`, falling back to `colour`).

`osmc:symbol` is `waycolor:background[:foreground[:foreground2]][:text:textcolor]`. The marking is
read from the first foreground symbol: its colour prefix and its shape suffix.
"""

from dataclasses import dataclass
from typing import Literal

Shape = Literal["stripe", "cross", "triangle", "dot", "unknown"]
Color = Literal["red", "blue", "yellow", "other", "unknown"]

MAIN_COLORS: frozenset[str] = frozenset({"red", "blue", "yellow"})
OTHER_COLORS: frozenset[str] = frozenset({"green", "black", "white", "orange", "purple", "brown"})
SHAPES: dict[str, Shape] = {
    "bar": "stripe",
    "stripe": "stripe",
    "cross": "cross",
    "triangle": "triangle",
    "dot": "dot",
    "circle": "dot",
}


@dataclass(frozen=True)
class Marking:
    shape: Shape
    color: Color
    raw: str


def _color(name: str) -> Color:
    if name in MAIN_COLORS:
        return name  # type: ignore[return-value]
    if name in OTHER_COLORS:
        return "other"
    return "unknown"


def _clean(value: str | None) -> str:
    return "".join((value or "").split()).lower()


def parse_marking(osmc: str | None, colour: str | None) -> Marking | None:
    """The marking of a route, or None when neither tag says anything."""
    symbol = _clean(osmc)
    if symbol:
        parts = symbol.split(":")
        waycolor = parts[0]
        foreground = parts[2] if len(parts) > 2 else ""
        if foreground and "_" in foreground:
            prefix, _, suffix = foreground.partition("_")
            color = _color(prefix)
            if color == "unknown":
                color = _color(waycolor)
            return Marking(shape=SHAPES.get(suffix, "unknown"), color=color, raw=osmc or "")
        return Marking(shape="unknown", color=_color(waycolor), raw=osmc or "")
    plain = _clean(colour)
    if plain:
        return Marking(shape="unknown", color=_color(plain), raw=colour or "")
    return None

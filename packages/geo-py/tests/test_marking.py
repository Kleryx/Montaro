"""Parsing of Romanian trail markings from osmc:symbol and colour."""

import pytest
from montaro_geo.marking import Marking, parse_marking

CASES = [
    # osmc:symbol, colour, shape, color
    ("red:white:red_bar", None, "stripe", "red"),
    ("blue:white:blue_cross", None, "cross", "blue"),
    ("yellow:white:yellow_triangle", None, "triangle", "yellow"),
    ("red:white:red_dot", None, "dot", "red"),
    ("red:white:red_circle", None, "dot", "red"),
    ("green:white:green_bar", None, "stripe", "other"),
    ("red:white", None, "unknown", "red"),
    ("RED:WHITE:RED_BAR", None, "stripe", "red"),
    ("red:white:red_bar:1:black", None, "stripe", "red"),
    ("blue:white:blue_stripe", None, "stripe", "blue"),
    (" red : white : red_bar ", None, "stripe", "red"),
    ("yellow:white:yellow_dot", None, "dot", "yellow"),
    ("blue:white:blue_triangle", None, "triangle", "blue"),
    ("red:white:red_cross", None, "cross", "red"),
    ("orange:white:orange_bar", None, "stripe", "other"),
    ("red:white:red_lower", None, "unknown", "red"),
    ("red:white:red_bar:blue_dot", None, "stripe", "red"),
    ("red:white:x_bar", None, "stripe", "red"),
    ("pink:white", None, "unknown", "unknown"),
    ("purple:white:purple_triangle", None, "triangle", "other"),
    ("red:white:red_bar", "blue", "stripe", "red"),
    (None, "red", "unknown", "red"),
    (None, "Blue", "unknown", "blue"),
    ("", "yellow", "unknown", "yellow"),
    (None, "green", "unknown", "other"),
]


@pytest.mark.parametrize(("osmc", "colour", "shape", "color"), CASES)
def test_parse_marking(osmc: str | None, colour: str | None, shape: str, color: str) -> None:
    marking = parse_marking(osmc, colour)
    assert marking is not None
    assert (marking.shape, marking.color) == (shape, color)


def test_table_has_at_least_20_cases() -> None:
    assert len(CASES) >= 20


@pytest.mark.parametrize(("osmc", "colour"), [("", None), (None, None), ("", ""), ("   ", " ")])
def test_nothing_known_returns_none(osmc: str | None, colour: str | None) -> None:
    assert parse_marking(osmc, colour) is None


def test_raw_keeps_original_value() -> None:
    assert parse_marking("RED:WHITE:RED_BAR", None) == Marking("stripe", "red", "RED:WHITE:RED_BAR")
    assert parse_marking(None, "Blue") == Marking("unknown", "blue", "Blue")

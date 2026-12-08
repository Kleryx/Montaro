"""Parsing of a CAP 1.2 alert or an Atom feed of CAP alerts (MeteoAlarm).

Nothing is interpreted: severity is mapped to a level and the texts are kept as published.
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from xml.etree.ElementTree import Element

from defusedxml import ElementTree as ET

SEVERITY_LEVEL = {"moderate": "yellow", "severe": "orange", "extreme": "red"}


@dataclass
class ParsedAlert:
    identifier: str
    level: str
    event: dict[str, str] = field(default_factory=dict)  # by language ("ro", "en", "")
    description: dict[str, str] = field(default_factory=dict)
    onset: datetime | None = None
    expires: datetime | None = None
    area_descs: list[str] = field(default_factory=list)
    url: str | None = None


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _child(parent: Element, name: str) -> Element | None:
    return next((c for c in parent if _local(c.tag) == name), None)


def _text(parent: Element, name: str) -> str | None:
    child = _child(parent, name)
    value = (child.text or "").strip() if child is not None else ""
    return value or None


def parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return (parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)).astimezone(UTC)


def _language(value: str | None) -> str:
    return (value or "").split("-")[0].lower()


def parse_alert(alert: Element) -> ParsedAlert | None:
    """A CAP `<alert>`; `None` for a warning below yellow, cancelled or without identifier."""
    identifier = _text(alert, "identifier")
    if identifier is None or (_text(alert, "msgType") or "").lower() == "cancel":
        return None
    result: ParsedAlert | None = None
    for info in (c for c in alert if _local(c.tag) == "info"):
        level = SEVERITY_LEVEL.get((_text(info, "severity") or "").lower())
        if level is None:
            continue
        if result is None:
            result = ParsedAlert(identifier=identifier, level=level)
        elif level != result.level:
            continue
        lang = _language(_text(info, "language"))
        event = _text(info, "event")
        if event:
            result.event.setdefault(lang, event)
        description = _text(info, "description")
        if description:
            result.description.setdefault(lang, description)
        result.onset = result.onset or parse_time(_text(info, "onset") or _text(info, "effective"))
        result.expires = result.expires or parse_time(_text(info, "expires"))
        result.url = result.url or _text(info, "web")
        for area in (c for c in info if _local(c.tag) == "area"):
            desc = _text(area, "areaDesc")
            if desc and desc not in result.area_descs:
                result.area_descs.append(desc)
    return result


def parse_document(xml: bytes) -> tuple[list[ParsedAlert], list[str]]:
    """The alerts embedded in a document and the links of CAP documents still to fetch."""
    root = ET.fromstring(xml)
    alerts: list[ParsedAlert] = []
    links: list[str] = []
    for element in root.iter():
        name = _local(element.tag)
        if name == "alert":
            parsed = parse_alert(element)
            if parsed is not None:
                alerts.append(parsed)
        elif name == "link" and element.get("href") and "cap" in (element.get("type") or ""):
            links.append(element.get("href", ""))
    return alerts, links

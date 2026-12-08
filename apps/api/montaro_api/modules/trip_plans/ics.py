"""iCalendar (RFC 5545) file of a trip plan, so the user can add it to a personal calendar.

The file holds only the trip itself: never the trusted contact's name or e-mail, never notes or
coordinates. All times are UTC.
"""

import uuid
from datetime import UTC, datetime, timedelta

ALARM_BEFORE = timedelta(minutes=30)
PRODID = "-//Montaro//Trip plans//EN"

TEXTS = {
    "ro": {
        "summary": "Tură: {name}",
        "unknown": "necunoscut",
        "confirm": "Confirmă întoarcerea în Montaro",
        "alarm": "Confirmă întoarcerea în Montaro",
    },
    "en": {
        "summary": "Trip: {name}",
        "unknown": "unknown",
        "confirm": "Confirm your return in Montaro",
        "alarm": "Confirm your return in Montaro",
    },
}


def _escape(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
        .replace("\r", "\\n")
    )


def _fold(line: str) -> str:
    """Fold a content line to at most 75 octets, never splitting a UTF-8 character."""
    out: list[str] = []
    current = ""
    size = 0
    limit = 75
    for char in line:
        width = len(char.encode())
        if size + width > limit:
            out.append(current)
            current, size, limit = " ", 1, 75
        current += char
        size += width
    out.append(current)
    return "\r\n".join(out)


def _utc(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def trip_uid(trip_id: uuid.UUID) -> str:
    return f"trip-plan-{trip_id}@montaro"


def build_ics(
    *,
    trip_id: uuid.UUID,
    name: str | None,
    start_at: datetime,
    expected_return_at: datetime,
    created_at: datetime,
    updated_at: datetime,
    plan_url: str,
    locale: str,
) -> bytes:
    texts = TEXTS.get(locale, TEXTS["ro"])
    title = texts["summary"].format(name=name or texts["unknown"])
    description = f"{plan_url}\n{texts['confirm']}"
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:{PRODID}",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:{trip_uid(trip_id)}",
        f"DTSTAMP:{_utc(created_at)}",
        f"LAST-MODIFIED:{_utc(updated_at)}",
        f"DTSTART:{_utc(start_at)}",
        f"DTEND:{_utc(expected_return_at)}",
        f"SUMMARY:{_escape(title)}",
        f"DESCRIPTION:{_escape(description)}",
        f"URL:{plan_url}",
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        f"DESCRIPTION:{_escape(texts['alarm'])}",
        f"TRIGGER;VALUE=DATE-TIME:{_utc(expected_return_at - ALARM_BEFORE)}",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    return ("\r\n".join(_fold(line) for line in lines) + "\r\n").encode()

"""Parser of the official timetable XML (Informatică Feroviară, data.gov.ro).

Format documented in `docs/cercetare/mers-trenuri.md`. The file is read as a stream
(`iterparse`, with `defusedxml`) and the parser fails loudly on anything it does not understand:
a missing attribute used here is a `TransitFormatError`, never a guess.
"""

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from xml.etree.ElementTree import Element

from defusedxml.ElementTree import iterparse

DAY_S = 86_400
PASSENGER_STOPS = ("C", "A")


class TransitFormatError(ValueError):
    """The file does not follow the documented format."""


@dataclass(slots=True)
class StopTime:
    code: str
    name: str
    seq: int
    arrival_s: int | None
    departure_s: int | None


@dataclass(slots=True)
class Train:
    number: str
    category: str | None
    operator_code: str | None
    service_days: list[date]
    stops: list[StopTime]
    extra_variants: int = 0


@dataclass(slots=True)
class Timetable:
    valid_from: date
    valid_until: date
    export_date: date | None
    trains: list[Train] = field(default_factory=list)
    #: Problems found while reading: (code, details).
    issues: list[tuple[str, dict[str, object]]] = field(default_factory=list)


def _req(element: Element, name: str) -> str:
    value = element.get(name)
    if value is None or value == "":
        raise TransitFormatError(f"<{element.tag}> has no attribute {name}")
    return value


def _date(value: str, where: str) -> date:
    try:
        return datetime.strptime(value, "%Y%m%d").date()
    except ValueError:
        raise TransitFormatError(f"{where}: bad date {value!r}") from None


def _int(value: str, where: str) -> int:
    try:
        return int(value)
    except ValueError:
        raise TransitFormatError(f"{where}: bad number {value!r}") from None


def service_days(
    calendar: list[Element], valid_from: date, valid_until: date, number: str
) -> list[date]:
    """Days a train runs: `Da` intervals matching the weekday mask, minus the exclusions."""
    if not calendar:
        span = (valid_until - valid_from).days
        return [valid_from + timedelta(days=i) for i in range(span + 1)]
    included: set[date] = set()
    excluded: set[date] = set()
    for entry in calendar:
        where = f"train {number} CalendarTren"
        start = _date(_req(entry, "DeLa"), where)
        end = _date(_req(entry, "PinaLa"), where)
        mask = _int(_req(entry, "Zile"), where) & 0x7F
        target = included if entry.get("Tip", "Da") == "Da" else excluded
        day = max(start, valid_from)
        while day <= min(end, valid_until):
            if mask >> day.weekday() & 1:
                target.add(day)
            day += timedelta(days=1)
    return sorted(included - excluded)


def _times(values: list[int | None]) -> list[int | None]:
    """Hours keep increasing past midnight: add a day to every hour below the previous one."""
    result: list[int | None] = []
    last = 0
    offset = 0
    for value in values:
        if value is None:
            result.append(None)
            continue
        adjusted = value + offset
        while adjusted < last:
            offset += DAY_S
            adjusted += DAY_S
        last = adjusted
        result.append(adjusted)
    return result


def _hour(element: Element, name: str, where: str) -> int | None:
    value = _int(_req(element, name), where)
    return None if value < 0 else value


def stops_of(trasa: Element, number: str) -> list[StopTime]:
    where = f"train {number}"
    legs = sorted(
        (e for e in trasa if e.tag == "ElementTrasa"),
        key=lambda e: _int(_req(e, "Secventa"), where),
    )
    if not legs:
        raise TransitFormatError(f"{where}: Trasa without ElementTrasa")
    # Interleaved hours of the whole trip: dep0, arr0, dep1, arr1, ...
    raw: list[int | None] = []
    for leg in legs:
        raw.append(_hour(leg, "OraP", where))
        raw.append(_hour(leg, "OraS", where))
    hours = _times(raw)
    stops: list[StopTime] = []
    first = legs[0]
    stops.append(
        StopTime(
            _req(first, "CodStaOrigine"), _req(first, "DenStaOrigine"), 1, None, hours[0]
        )
    )
    for k, leg in enumerate(legs):
        arrival = hours[2 * k + 1]
        code, name = _req(leg, "CodStaDest"), _req(leg, "DenStaDestinatie")
        if k + 1 == len(legs):
            stops.append(StopTime(code, name, len(stops) + 1, arrival, None))
            continue
        nxt = legs[k + 1]
        if _req(nxt, "CodStaOrigine") != code:
            raise TransitFormatError(f"{where}: legs {k + 1} and {k + 2} do not connect")
        if _req(nxt, "TipOprire") in PASSENGER_STOPS:
            stops.append(StopTime(code, name, len(stops) + 1, arrival, hours[2 * k + 2]))
    return stops


def _train(element: Element, valid_from: date, valid_until: date, issues: list) -> Train:
    number = _req(element, "Numar")
    trase = [t for e in element if e.tag == "Trase" for t in e if t.tag == "Trasa"]
    if not trase:
        raise TransitFormatError(f"train {number}: no Trasa")
    calendar = [
        c for e in element if e.tag == "RestrictiiTren" for c in e if c.tag == "CalendarTren"
    ]
    if len(trase) > 1:
        issues.append(("extra_route_variants", {"train": number, "ignored": len(trase) - 1}))
    return Train(
        number=number,
        category=element.get("CategorieTren"),
        operator_code=element.get("Operator"),
        service_days=service_days(calendar, valid_from, valid_until, number),
        stops=stops_of(trase[0], number),
        extra_variants=len(trase) - 1,
    )


def parse_file(path: Path) -> Timetable:
    """Reads the file as a stream; the header `<Mt>` comes before the trains."""
    timetable: Timetable | None = None
    for event, element in iterparse(str(path), events=("start", "end")):
        if event == "start" and element.tag == "Mt":
            timetable = Timetable(
                valid_from=_date(_req(element, "MtValabilDeLa"), "Mt"),
                valid_until=_date(_req(element, "MtValabilPinaLa"), "Mt"),
                export_date=_date(element.get("DataExport") or "", "Mt")
                if element.get("DataExport")
                else None,
            )
        elif event == "end" and element.tag == "Tren":
            if timetable is None:
                raise TransitFormatError("Tren before Mt")
            timetable.trains.append(
                _train(element, timetable.valid_from, timetable.valid_until, timetable.issues)
            )
            element.clear()
    if timetable is None:
        raise TransitFormatError("no <Mt> element: not a timetable file")
    return timetable

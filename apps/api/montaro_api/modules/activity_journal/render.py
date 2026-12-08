"""The journal as HTML with inline SVG (track sketch and profile), turned into PDF by WeasyPrint.

The sketch has no background map: only the line, a scale bar and a north arrow, so nothing but the
user's own data is printed.
"""

import math
from datetime import UTC
from html import escape
from zoneinfo import ZoneInfo

from montaro_api.modules.activities.schemas import Activity

ZONE = ZoneInfo("Europe/Bucharest")
SKETCH_W, SKETCH_H, PAD = 500.0, 300.0, 16.0
PROFILE_W, PROFILE_H = 500.0, 150.0


def duration(seconds: int, tx: dict[str, str]) -> str:
    minutes = round(seconds / 60)
    h, m = divmod(minutes, 60)
    return tx["hours"].format(h=h, m=m) if h else tx["minutes"].format(m=m)


def number(value: float, locale: str, decimals: int = 0) -> str:
    text = f"{value:,.{decimals}f}"
    if locale.startswith("ro"):
        text = text.replace(",", " ").replace(".", ",")
    return text


def km(meters: float, locale: str) -> str:
    return f"{number(meters / 1000, locale, 1)} km" if meters >= 1000 else f"{number(meters, locale)} m"


def meters(value: float | None, locale: str, tx: dict[str, str]) -> str:
    return tx["unknown"] if value is None else f"{number(value, locale)} m"


def started(activity: Activity, tx: dict[str, str]) -> str:
    at = activity.started_at
    if at.tzinfo is None:
        at = at.replace(tzinfo=UTC)
    local = at.astimezone(ZONE)
    month = tx["months"].split()[local.month - 1]
    return tx["date"].format(d=local.day, month=month, y=local.year, hm=local.strftime("%H:%M"))


def _nice(value: float) -> float:
    if value <= 0:
        return 0
    exp = 10 ** math.floor(math.log10(value))
    for step in (5, 2, 1):
        if step * exp <= value:
            return step * exp
    return exp


def sketch_svg(coordinates: list[tuple[float, float]], locale: str, tx: dict[str, str]) -> str:
    """The track in a local equirectangular projection, with a scale bar and north arrow."""
    if len(coordinates) < 2:
        return ""
    lat0 = sum(c[1] for c in coordinates) / len(coordinates)
    kx = 111_320 * math.cos(math.radians(lat0))
    ky = 110_540
    xs = [c[0] * kx for c in coordinates]
    ys = [c[1] * ky for c in coordinates]
    span_x, span_y = max(xs) - min(xs) or 1, max(ys) - min(ys) or 1
    scale = min((SKETCH_W - 2 * PAD) / span_x, (SKETCH_H - 2 * PAD - 24) / span_y)  # px per m
    ox = (SKETCH_W - span_x * scale) / 2
    oy = (SKETCH_H - 24 - span_y * scale) / 2
    points = " ".join(
        f"{ox + (x - min(xs)) * scale:.1f},{oy + (max(ys) - y) * scale:.1f}"
        for x, y in zip(xs, ys, strict=True)
    )
    start = points.split(" ")[0].split(",")
    end = points.split(" ")[-1].split(",")
    bar_m = _nice((SKETCH_W / 4) / scale)
    bar_px = bar_m * scale
    by = SKETCH_H - 10
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SKETCH_W:.0f} {SKETCH_H:.0f}" width="100%">
<rect x="0" y="0" width="{SKETCH_W:.0f}" height="{SKETCH_H:.0f}" fill="#fff" stroke="#999"/>
<polyline points="{points}" fill="none" stroke="#C2410C" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="{start[0]}" cy="{start[1]}" r="4" fill="#15803D"/>
<rect x="{float(end[0]) - 4:.1f}" y="{float(end[1]) - 4:.1f}" width="8" height="8" fill="#1F2937"/>
<line x1="{PAD}" y1="{by}" x2="{PAD + bar_px:.1f}" y2="{by}" stroke="#111" stroke-width="2"/>
<line x1="{PAD}" y1="{by - 4}" x2="{PAD}" y2="{by + 2}" stroke="#111" stroke-width="2"/>
<line x1="{PAD + bar_px:.1f}" y1="{by - 4}" x2="{PAD + bar_px:.1f}" y2="{by + 2}" stroke="#111" stroke-width="2"/>
<text x="{PAD + bar_px + 6:.1f}" y="{by + 4}" font-size="11">{escape(km(bar_m, locale))}</text>
<polygon points="{SKETCH_W - 24},{36} {SKETCH_W - 16},{14} {SKETCH_W - 8},{36} {SKETCH_W - 16},{30}" fill="#111"/>
<text x="{SKETCH_W - 16}" y="50" font-size="12" text-anchor="middle" font-weight="bold">{escape(tx["north"])}</text>
</svg>"""


def profile_svg(activity: Activity, locale: str) -> str:
    pairs = [
        (d, e)
        for d, e in zip(activity.profile.distances_m, activity.profile.elevations_m, strict=False)
        if e is not None
    ]
    if len(pairs) < 2:
        return ""
    d_max = pairs[-1][0] or 1
    e_min, e_max = min(e for _, e in pairs), max(e for _, e in pairs)
    e_span = (e_max - e_min) or 1
    left, bottom, top = 48.0, PROFILE_H - 20, 10.0
    width = PROFILE_W - left - 8

    def xy(d: float, e: float) -> str:
        return f"{left + d / d_max * width:.1f},{bottom - (e - e_min) / e_span * (bottom - top):.1f}"

    line = " ".join(xy(d, e) for d, e in pairs)
    area = f"{left:.1f},{bottom:.1f} {line} {left + width:.1f},{bottom:.1f}"
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {PROFILE_W:.0f} {PROFILE_H:.0f}" width="100%">
<polygon points="{area}" fill="#FED7AA"/>
<polyline points="{line}" fill="none" stroke="#C2410C" stroke-width="1.5"/>
<line x1="{left}" y1="{bottom}" x2="{left + width:.1f}" y2="{bottom}" stroke="#666"/>
<line x1="{left}" y1="{top}" x2="{left}" y2="{bottom}" stroke="#666"/>
<text x="{left - 4}" y="{top + 8}" font-size="10" text-anchor="end">{number(e_max, locale)} m</text>
<text x="{left - 4}" y="{bottom}" font-size="10" text-anchor="end">{number(e_min, locale)} m</text>
<text x="{left}" y="{PROFILE_H - 4}" font-size="10">0</text>
<text x="{left + width:.1f}" y="{PROFILE_H - 4}" font-size="10" text-anchor="end">{escape(km(d_max, locale))}</text>
</svg>"""


CSS = """
@page { size: A4; margin: 16mm; }
body { font-family: "DejaVu Sans", "Noto Sans", sans-serif; font-size: 10pt; color: #111; }
h1 { font-size: 18pt; margin: 0 0 2mm; }
h2 { font-size: 12pt; margin: 6mm 0 2mm; border-bottom: 1px solid #ccc; }
.meta { color: #444; margin: 0; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: 1mm 2mm; border-bottom: 1px solid #eee; }
td.n, th.n { text-align: right; }
.notes { white-space: pre-wrap; }
footer { margin-top: 8mm; font-size: 8pt; color: #444; }
"""


def journal_html(activity: Activity, locale: str, tx: dict[str, str]) -> str:
    e = escape
    stats = [
        (tx["distance"], km(activity.distance_m, locale)),
        (tx["moving_time"], duration(activity.moving_time_s, tx)),
        (tx["elapsed_time"], duration(activity.elapsed_time_s, tx)),
        (tx["ascent"], meters(activity.ascent_m, locale, tx)),
        (tx["descent"], meters(activity.descent_m, locale, tx)),
        (tx["max_ele"], meters(activity.max_ele_m, locale, tx)),
    ]
    stat_rows = "".join(f"<tr><th>{e(k)}</th><td class='n'>{e(v)}</td></tr>" for k, v in stats)
    if activity.splits:
        split_rows = "".join(
            f"<tr><td>{s.km}</td><td class='n'>{e(duration(s.duration_s, tx))}</td>"
            f"<td class='n'>{e(meters(s.ascent_m, locale, tx))}</td></tr>"
            for s in activity.splits
        )
        splits = (
            f"<table><thead><tr><th>{e(tx['km'])}</th><th class='n'>{e(tx['duration'])}</th>"
            f"<th class='n'>{e(tx['ascent'])}</th></tr></thead><tbody>{split_rows}</tbody></table>"
        )
    else:
        splits = f"<p>{e(tx['no_splits'])}</p>"
    profile = profile_svg(activity, locale) or f"<p>{e(tx['no_profile'])}</p>"
    notes = (
        f"<p class='notes'>{e(activity.notes)}</p>"
        if activity.notes and activity.notes.strip()
        else f"<p>{e(tx['no_notes'])}</p>"
    )
    trail = (
        f"<p class='meta'>{e(tx['trail'])}: {e(activity.trail.name)}</p>" if activity.trail else ""
    )
    elevation = tx["ele_dem"] if activity.elevation_source == "dem" else tx["ele_gps"]
    lang = "en" if locale.startswith("en") else "ro"
    return f"""<!DOCTYPE html>
<html lang="{lang}"><head><meta charset="utf-8"><title>{e(activity.name)}</title>
<style>{CSS}</style></head><body>
<p class="meta">{e(tx["title"])}</p>
<h1>{e(activity.name)}</h1>
<p class="meta">{e(tx["type." + activity.type])} · {e(started(activity, tx))}</p>
{trail}
<h2>{e(tx["track"])}</h2>
{sketch_svg(list(activity.geometry.coordinates), locale, tx)}
<h2>{e(tx["stats"])}</h2>
<table>{stat_rows}</table>
<h2>{e(tx["profile"])}</h2>
{profile}
<h2>{e(tx["splits"])}</h2>
{splits}
<h2>{e(tx["notes"])}</h2>
{notes}
<footer><p>{e(tx["generated"])}</p><p>{e(elevation)}</p></footer>
</body></html>"""

"""Clients of the official photo APIs. Each one returns only photos with an accepted licence.

Nothing here scrapes: Wikimedia Commons API, Flickr API (licence filter) and Mapillary API.
Openverse has no search by coordinates, so it cannot place a photo; see `OpenverseSource`.
"""

import html
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from math import cos, radians
from typing import Any

import httpx

from montaro_pipelines.common.http import make_client, with_retries
from montaro_pipelines.photos.config import ImportSettings
from montaro_pipelines.photos.licenses import License, make, parse

MIN_SIDE_PX = 1024
SOURCE_NAMES = ("commons", "flickr", "openverse", "mapillary")


@dataclass(frozen=True)
class Candidate:
    """A photo found in a source, with real coordinates, before any download."""

    provider: str
    source_id: str
    source_url: str
    image_url: str
    width: int
    height: int
    license: License
    author: str | None
    author_url: str | None
    title: str | None
    taken_at: datetime | None
    camera: tuple[float, float] | None  # (lon, lat)
    subject: tuple[float, float] | None  # (lon, lat)
    heading: float | None  # degrees clockwise from north, when the source tells it

    @property
    def point(self) -> tuple[float, float]:
        """Where the photo is matched: the subject when known, otherwise the camera."""
        point = self.subject or self.camera
        if point is None:
            raise ValueError("candidate without coordinates")
        return point


@dataclass
class SearchStats:
    queries: int = 0
    truncated: int = 0  # queries that hit the result limit of the API
    rejected: dict[str, int] = field(default_factory=dict)

    def reject(self, reason: str) -> None:
        self.rejected[reason] = self.rejected.get(reason, 0) + 1


class RateLimitedError(RuntimeError):
    pass


class Source:
    name = ""
    max_radius_m = 5000
    min_interval_s = 0.5

    def __init__(
        self,
        settings: ImportSettings,
        client: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self.settings = settings
        self.client = client or make_client()
        self.stats = SearchStats()
        self._sleep = sleep
        self._last = 0.0

    def unavailable_reason(self) -> str | None:
        """Why the source cannot run (missing key, ...), or None when it can."""
        return None

    def search(self, lon: float, lat: float, radius_m: int) -> list[Candidate]:
        raise NotImplementedError

    def _get_json(self, url: str, params: dict[str, Any]) -> Any:
        def once() -> Any:
            wait = self._last + self.min_interval_s - time.monotonic()
            if wait > 0:
                self._sleep(wait)
            self._last = time.monotonic()
            response = self.client.get(url, params=params)
            if response.status_code == 429:
                raise RateLimitedError(f"{self.name}: prea multe cereri (429)")
            response.raise_for_status()
            return response.json()

        for attempt in range(4):
            try:
                return with_retries(once, sleep=self._sleep)
            except RateLimitedError:
                if attempt == 3:
                    raise
                self._sleep(30 * (attempt + 1))
        raise RateLimitedError(self.name)  # unreachable


def _text(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = html.unescape(re.sub(r"<[^>]+>", " ", value))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or None


_DATE = re.compile(r"(\d{4})[-:](\d{2})[-:](\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?")


def parse_date(value: str | None) -> datetime | None:
    """A date as written by the source, kept as is (time zone unknown, stored as UTC)."""
    found = _DATE.search(value or "")
    if found is None:
        return None
    year, month, day, hour, minute, second = (int(g) if g else 0 for g in found.groups())
    try:
        return datetime(year, month, day, hour, minute, second, tzinfo=UTC)
    except ValueError:
        return None


# --- Wikimedia Commons ---------------------------------------------------------------------


class CommonsSource(Source):
    name = "commons"
    max_radius_m = 10_000  # API limit
    min_interval_s = 0.25
    LIMIT = 500
    URL = "https://commons.wikimedia.org/w/api.php"
    MIMES = ("image/jpeg", "image/png", "image/webp")

    def search(self, lon: float, lat: float, radius_m: int) -> list[Candidate]:
        params: dict[str, Any] = {
            "action": "query", "format": "json", "formatversion": "2",
            "generator": "geosearch", "ggscoord": f"{lat}|{lon}",
            "ggsradius": max(10, min(radius_m, self.max_radius_m)),
            "ggsnamespace": "6", "ggslimit": str(self.LIMIT), "ggsprimary": "all",
            "prop": "imageinfo|coordinates", "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "2048", "coprop": "type", "coprimary": "all", "colimit": "max",
            "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist|DateTimeOriginal|ObjectName",
        }  # fmt: skip
        pages: dict[int, dict[str, Any]] = {}
        for _ in range(40):  # follows the API continuation; one request is usually enough
            data = self._get_json(self.URL, params)
            for page in data.get("query", {}).get("pages", []):
                merged = pages.setdefault(page["pageid"], {})
                for key, value in page.items():
                    if isinstance(value, list) and isinstance(merged.get(key), list):
                        merged[key].extend(value)
                    else:
                        merged[key] = value
            if "continue" not in data:
                break
            params = {**params, **data["continue"]}
        self.stats.queries += 1
        if len(pages) >= self.LIMIT:
            self.stats.truncated += 1
        found = (self._candidate(page) for page in pages.values())
        return [c for c in found if c is not None]

    def _candidate(self, page: dict[str, Any]) -> Candidate | None:
        info = (page.get("imageinfo") or [None])[0]
        if info is None:
            return None
        if info.get("mime") not in self.MIMES:
            self.stats.reject("not_a_photo_format")
            return None
        width, height = int(info.get("width") or 0), int(info.get("height") or 0)
        if max(width, height) < MIN_SIDE_PX:
            self.stats.reject("too_small")
            return None
        meta = {k: v.get("value") for k, v in (info.get("extmetadata") or {}).items()}
        licence = parse(meta.get("LicenseShortName"), meta.get("LicenseUrl"))
        if licence is None:
            self.stats.reject("license_not_allowed")
            return None
        artist_html = meta.get("Artist") or ""
        author = _text(artist_html)
        if licence.attribution_required and author is None:
            self.stats.reject("no_author")
            return None
        link = re.search(r'href="([^"]+)"', artist_html)
        author_url = link.group(1) if link else None
        if author_url and author_url.startswith("//"):
            author_url = "https:" + author_url
        camera: tuple[float, float] | None = None
        subject: tuple[float, float] | None = None
        for coord in page.get("coordinates") or []:
            point = (float(coord["lon"]), float(coord["lat"]))
            if coord.get("type") == "object":
                subject = point
            elif coord.get("type") == "camera" or coord.get("primary"):
                camera = point
        if camera is None and subject is None:
            self.stats.reject("no_coordinates")
            return None
        title = _text(meta.get("ObjectName")) or re.sub(
            r"\.\w+$", "", str(page.get("title", "")).removeprefix("File:").replace("_", " ")
        )
        return Candidate(
            provider=self.name,
            source_id=str(page["pageid"]),
            source_url=info["descriptionurl"],
            image_url=info.get("thumburl") or info["url"],
            width=width,
            height=height,
            license=licence,
            author=author,
            author_url=author_url,
            title=title or None,
            taken_at=parse_date(meta.get("DateTimeOriginal")),
            camera=camera,
            subject=subject,
            heading=None,  # the API does not expose the heading of a Commons photo
        )


# --- Flickr ----------------------------------------------------------------------------------

# Flickr licence ids we accept: 4 CC BY, 5 CC BY-SA, 9 CC0, 10 Public Domain Mark.
FLICKR_LICENSES: dict[str, tuple[str, str | None]] = {
    "4": ("by", "2.0"),
    "5": ("by-sa", "2.0"),
    "9": ("cc0", None),
    "10": ("pdm", None),
}
FLICKR_MIN_ACCURACY = 14  # street level or better; the rest is an approximate place, not a spot


class FlickrSource(Source):
    name = "flickr"
    max_radius_m = 5000
    min_interval_s = 1.1  # 3600 requests per hour per key
    PAGES = 4
    URL = "https://api.flickr.com/services/rest/"
    SIZES = ("k", "h", "l")

    def unavailable_reason(self) -> str | None:
        if not self.settings.flickr_api_key:
            return "FLICKR_API_KEY nu e setat (cheie Flickr API)"
        return None

    def search(self, lon: float, lat: float, radius_m: int) -> list[Candidate]:
        out: list[Candidate] = []
        extras = "license,owner_name,geo,date_taken,path_alias,url_o,o_dims,url_k,url_h,url_l"
        for page in range(1, self.PAGES + 1):
            data = self._get_json(
                self.URL,
                {
                    "method": "flickr.photos.search", "api_key": self.settings.flickr_api_key,
                    "lat": lat, "lon": lon, "radius": min(radius_m, self.max_radius_m) / 1000,
                    "radius_units": "km", "license": ",".join(FLICKR_LICENSES),
                    "has_geo": 1, "content_types": 0, "safe_search": 1, "per_page": 250,
                    "page": page, "extras": extras, "format": "json", "nojsoncallback": 1,
                },
            )  # fmt: skip
            if data.get("stat") != "ok":
                raise RuntimeError(f"flickr: {data.get('message', 'eroare necunoscută')}")
            block = data["photos"]
            for photo in block.get("photo", []):
                candidate = self._candidate(photo)
                if candidate is not None:
                    out.append(candidate)
            if page >= int(block.get("pages", 1)):
                break
            if page == self.PAGES:
                self.stats.truncated += 1
        self.stats.queries += 1
        return out

    def _candidate(self, photo: dict[str, Any]) -> Candidate | None:
        code = FLICKR_LICENSES.get(str(photo.get("license")))
        licence = make(*code) if code else None
        if licence is None:
            self.stats.reject("license_not_allowed")
            return None
        if int(photo.get("accuracy") or 0) < FLICKR_MIN_ACCURACY:
            self.stats.reject("imprecise_location")
            return None
        try:
            point = (float(photo["longitude"]), float(photo["latitude"]))
        except (KeyError, ValueError):
            self.stats.reject("no_coordinates")
            return None
        if point == (0.0, 0.0):
            self.stats.reject("no_coordinates")
            return None
        for size in self.SIZES:
            if photo.get(f"url_{size}"):
                url, width, height = (
                    photo[f"url_{size}"],
                    int(photo.get(f"width_{size}") or 0),
                    int(photo.get(f"height_{size}") or 0),
                )
                break
        else:
            self.stats.reject("too_small")
            return None
        if max(width, height) < MIN_SIDE_PX:
            self.stats.reject("too_small")
            return None
        owner = str(photo["owner"])
        author = _text(photo.get("ownername")) or None
        if licence.attribution_required and author is None:
            self.stats.reject("no_author")
            return None
        return Candidate(
            provider=self.name,
            source_id=str(photo["id"]),
            source_url=f"https://www.flickr.com/photos/{owner}/{photo['id']}",
            image_url=url,
            width=width,
            height=height,
            license=licence,
            author=author,
            author_url=f"https://www.flickr.com/people/{owner}/",
            title=_text(photo.get("title")),
            taken_at=parse_date(photo.get("datetaken")),
            camera=point,
            subject=None,
            heading=None,
        )


# --- Mapillary -------------------------------------------------------------------------------

MAPILLARY_LICENSE = make("by-sa", "4.0")  # Mapillary publishes its street-level imagery as CC BY-SA


class MapillarySource(Source):
    name = "mapillary"
    max_radius_m = 3000  # the API limits the size of the bounding box
    min_interval_s = 0.2
    LIMIT = 2000
    URL = "https://graph.mapillary.com/images"

    def unavailable_reason(self) -> str | None:
        if not self.settings.mapillary_token:
            return "MAPILLARY_ACCESS_TOKEN nu e setat (token Mapillary API)"
        return None

    def search(self, lon: float, lat: float, radius_m: int) -> list[Candidate]:
        radius = min(radius_m, self.max_radius_m)
        dlat = radius / 111_320
        dlon = radius / (111_320 * cos(radians(lat)))
        data = self._get_json(
            self.URL,
            {
                "access_token": self.settings.mapillary_token,
                "bbox": f"{lon - dlon},{lat - dlat},{lon + dlon},{lat + dlat}",
                "limit": self.LIMIT, "is_pano": "false",
                "fields": "id,geometry,compass_angle,captured_at,thumb_2048_url,creator",
            },
        )  # fmt: skip
        images = data.get("data", [])
        self.stats.queries += 1
        if len(images) >= self.LIMIT:
            self.stats.truncated += 1
        found = (self._candidate(image) for image in images)
        return [c for c in found if c is not None]

    def _candidate(self, image: dict[str, Any]) -> Candidate | None:
        url = image.get("thumb_2048_url")
        coords = (image.get("geometry") or {}).get("coordinates")
        if not url or not coords or MAPILLARY_LICENSE is None:
            self.stats.reject("incomplete_record")
            return None
        author = _text((image.get("creator") or {}).get("username"))
        if author is None:
            self.stats.reject("no_author")
            return None
        captured = image.get("captured_at")
        angle = image.get("compass_angle")
        return Candidate(
            provider=self.name,
            source_id=str(image["id"]),
            source_url=f"https://www.mapillary.com/app/?pKey={image['id']}",
            image_url=url,
            width=2048,  # the 2048 px thumbnail: its long side; the real size is checked later
            height=1024,
            license=MAPILLARY_LICENSE,
            author=author,
            author_url=f"https://www.mapillary.com/app/user/{author}",
            title=None,
            taken_at=datetime.fromtimestamp(captured / 1000, tz=UTC) if captured else None,
            camera=(float(coords[0]), float(coords[1])),
            subject=None,
            heading=float(angle) % 360 if angle is not None else None,
        )


# --- Openverse -------------------------------------------------------------------------------


class OpenverseSource(Source):
    """Openverse has no search by coordinates and its records carry none.

    A photo can only be tied to a trail or a place through real coordinates, so nothing from
    Openverse can be used. The photos it indexes from Commons and Flickr are reached through
    those two sources directly. The source stays selectable so the choice is explicit.
    """

    name = "openverse"

    def unavailable_reason(self) -> str | None:
        return "Openverse API nu are căutare după coordonate: pozele lui vin prin Commons și Flickr"

    def search(self, lon: float, lat: float, radius_m: int) -> list[Candidate]:
        raise RuntimeError("openverse nu poate căuta după coordonate")


def make_sources(
    names: list[str], settings: ImportSettings, client: httpx.Client | None = None
) -> list[Source]:
    classes: dict[str, type[Source]] = {
        "commons": CommonsSource,
        "flickr": FlickrSource,
        "openverse": OpenverseSource,
        "mapillary": MapillarySource,
    }
    return [classes[name](settings, client) for name in names]

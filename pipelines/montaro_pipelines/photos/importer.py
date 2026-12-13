"""Runs the import: search, link, download, process, upload and save (or only count, dry-run)."""

import os
import re
import time
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from typing import Any

import httpx
from montaro_api.core import models as m
from montaro_api.modules.photos import processing
from montaro_api.modules.photos.imports import IMPORT_AUTHOR_ID, import_key, import_photo_id
from montaro_api.modules.photos.schema import PHOTOS
from montaro_api.modules.photos.service import variant_key
from montaro_api.modules.photos.settings import get_photo_settings
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from montaro_pipelines.common.http import NetworkUnavailableError, with_retries
from montaro_pipelines.photos import targets
from montaro_pipelines.photos.coverage import Coverage
from montaro_pipelines.photos.sources import MIN_SIDE_PX, Candidate, DailyLimitError, Source
from montaro_pipelines.photos.targets import Link, Query, Scope

Document = dict[str, Any]
MAX_CONSECUTIVE_ERRORS = 5

# Titles that are never hiking photos (found while cleaning the first import by hand):
# shots from the ISS, museums, interiors, events and lowland cities. A photo whose
# title matches is not downloaded.
TITLE_RULES: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (name, re.compile(rx))
    for name, rx in (
        ("spatiu", r"^ISS\d+-E|View of (Earth|Romania)"),
        ("muzeu", r"(?i)muze|museum|múzeum"),
        ("eveniment", r"(?i)\bfest\b|festival|concert|koncert|rockstadt|miting|electoral|\bPSD\b|\bPNL\b|ponta|raliul|\brally\b|parada"),
        ("cladire_oras", r"(?i)primări|city hall|\bpalatul\b|palace of"),
        (
            "oras_de_ses",
            r"(?i)cluj|kolozsvár|oradea|nagyvárad|\barad\b|galați|galati|giurgiu|alba iulia|alba carolina"
            r"|gyulafehérvár|turnu severin|târgu mureș|targu mures|marosvásárhely|\bdeva\b|mamaia|constanța|constanta",
        ),
    )
)
INTERIOR = re.compile(r"(?i)interior|inside|innen|belső")
INTERIOR_EXCEPT = re.compile(r"(?i)cetat|fortress|citadel|\bzid|wall")


def unwanted_title(title: str | None) -> str | None:
    """The rule a Commons title breaks, or None when the photo may be imported."""
    if not title:
        return None
    for name, rx in TITLE_RULES:
        if rx.search(title):
            return name
    if INTERIOR.search(title) and not INTERIOR_EXCEPT.search(title):
        return "interior"
    return None


Log = Callable[[str], None]


class StoreError(RuntimeError):
    """The photo storage failed; the run stops because every next upload would fail too."""


class MediaStore:
    def __init__(self, client: Any, bucket: str) -> None:
        self.client = client
        self.bucket = bucket

    #: Pauzele dintre încercări (secunde): o cădere scurtă de rețea nu oprește importul.
    RETRY_DELAYS = (5, 15, 30, 60, 120)

    def put(self, key: str, data: bytes) -> None:
        for attempt in range(len(self.RETRY_DELAYS) + 1):
            try:
                self.client.put_object(
                    Bucket=self.bucket,
                    Key=key,
                    Body=data,
                    ContentType="image/webp",
                    CacheControl="public, max-age=31536000, immutable",
                )
                return
            except Exception as exc:  # boto3 raises several families of errors
                if attempt == len(self.RETRY_DELAYS):
                    raise StoreError(f"Nu pot scrie în bucket-ul {self.bucket}: {exc}") from exc
                time.sleep(self.RETRY_DELAYS[attempt])


@dataclass
class ImportStats:
    found: int = 0
    unmatched: int = 0
    already_imported: int = 0
    imported: int = 0
    skipped: dict[str, int] = field(default_factory=dict)  # why a photo was not imported
    source_errors: dict[str, list[str]] = field(default_factory=dict)
    disabled_sources: dict[str, str] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    def skip(self, reason: str) -> None:
        self.skipped[reason] = self.skipped.get(reason, 0) + 1


def iter_queries(
    db: Database[Document], scope: Scope, max_radius_m: int, warnings: list[str]
) -> Iterator[Query]:
    """Search circles for trails, then places, then areas; the same circle only once."""
    seen: set[tuple[float, float, int]] = set()

    def fresh(query: Query) -> bool:
        key = (round(query.lon, 4), round(query.lat, 4), query.radius_m)
        if key in seen:
            return False
        seen.add(key)
        return True

    # Cursoarele se citesc întâi complet: căutările la surse durează ore, iar Atlas închide
    # un cursor lăsat deschis atât (CursorNotFound).
    for trail in list(targets.trails(db, scope)):
        yield from (q for q in targets.trail_queries(trail, max_radius_m) if fresh(q))
    for poi in list(targets.pois(db, scope)):
        query = targets.poi_query(poi, max_radius_m)
        if fresh(query):
            yield query
    for area in list(targets.areas(db, scope)):
        grid, cut = targets.area_queries(area, max_radius_m)
        if cut:
            warnings.append(
                f"Zona „{area['name']}” e prea mare: caut doar în primele "
                f"{targets.MAX_AREA_QUERIES} cercuri ale grilei."
            )
        yield from (q for q in grid if fresh(q))


class Importer:
    def __init__(
        self,
        db: Database[Document],
        scope: Scope,
        *,
        dry_run: bool,
        store: MediaStore | None,
        http: httpx.Client,
        log: Log,
    ) -> None:
        if not dry_run and store is None:
            raise ValueError("a real import needs a media store")
        self.db = db
        self.scope = scope
        self.dry_run = dry_run
        self.store = store
        self.http = http
        self.log = log
        self.stats = ImportStats()
        self.coverage = Coverage()
        self._seen: set[str] = set()

    def run(self, sources: list[Source]) -> None:
        for source in sources:
            self._run_source(source)

    def _run_source(self, source: Source) -> None:
        if source.by_name:
            self._run_name_source(source)
            return
        errors = 0
        done = 0
        queries = iter_queries(self.db, self.scope, source.max_radius_m, self.stats.warnings)
        # Reluare locală, opțională: cercurile deja căutate se scriu într-un fișier și se sar la
        # rularea următoare. MONTARO_PHOTO_SKIP_FIRST sare primele N căutări (ordinea naturală din
        # bază), pentru rulările de dinainte de fișier.
        resume_path = os.environ.get("MONTARO_PHOTO_RESUME_FILE")
        searched: set[str] = set()
        if resume_path and os.path.exists(resume_path):
            with open(resume_path) as fh:
                searched = {line.strip() for line in fh if line.strip()}
        resume = open(resume_path, "a") if resume_path else None  # noqa: SIM115
        skip_first = int(os.environ.get("MONTARO_PHOTO_SKIP_FIRST", "0"))
        if searched or skip_first:
            self.log(f"[{source.name}] reluare: sar {len(searched)} cercuri și primele {skip_first}")
        position = 0
        for query in queries:
            position += 1
            qkey = f"{source.name}:{query.lon:.4f}:{query.lat:.4f}:{query.radius_m}"
            if position <= skip_first or qkey in searched:
                continue
            try:
                candidates = source.search(query.lon, query.lat, query.radius_m)
                errors = 0
            except (httpx.HTTPError, NetworkUnavailableError, RuntimeError, ValueError) as exc:
                errors += 1
                self.stats.source_errors.setdefault(source.name, []).append(str(exc)[:200])
                self.log(f"[{source.name}] eroare la căutare: {exc}")
                if errors >= MAX_CONSECUTIVE_ERRORS:
                    reason = f"oprită după {errors} erori la rând; ultima: {exc}"
                    self.stats.disabled_sources[source.name] = reason
                    self.log(f"[{source.name}] {reason}")
                    return
                continue
            done += 1
            for candidate in candidates:
                self._handle(candidate)
            if resume is not None:
                resume.write(qkey + "\n")
                resume.flush()
            if done % 200 == 0:
                self.log(
                    f"[{source.name}] {done} căutări; potrivite {self.coverage.matched}, "
                    f"importate {self.stats.imported}"
                )
        for reason, count in source.stats.rejected.items():
            self.stats.skipped[f"{source.name}:{reason}"] = count
        if source.stats.truncated:
            self.stats.warnings.append(
                f"{source.name}: {source.stats.truncated} căutări au atins limita API-ului; "
                "pot lipsi poze în zonele foarte aglomerate."
            )

    def _run_name_source(self, source: Source) -> None:
        """A source without coordinates: one search per place or area name, with resume."""
        errors = 0
        done = 0
        resume_path = os.environ.get("MONTARO_PHOTO_RESUME_FILE")
        searched: set[str] = set()
        if resume_path and os.path.exists(resume_path):
            with open(resume_path) as fh:
                searched = {line.strip() for line in fh if line.strip()}
        resume = open(resume_path, "a") if resume_path else None  # noqa: SIM115
        todo = [
            t for t in targets.name_targets(self.db, self.scope)
            if f"{source.name}:{t.type}:{t.id}" not in searched
        ]  # fmt: skip
        self.log(f"[{source.name}] {len(todo)} nume de căutat")
        for target in todo:
            try:
                candidates = source.search_name(target)
                errors = 0
            except DailyLimitError as exc:
                self.stats.warnings.append(
                    f"{exc}; rularea s-a oprit după {done} nume și continuă de aici la o nouă "
                    "pornire (cu MONTARO_PHOTO_RESUME_FILE)."
                )
                self.log(f"[{source.name}] {exc}")
                break
            except (httpx.HTTPError, NetworkUnavailableError, RuntimeError, ValueError) as exc:
                errors += 1
                self.stats.source_errors.setdefault(source.name, []).append(str(exc)[:200])
                self.log(f"[{source.name}] eroare la căutarea „{target.name}”: {exc}")
                if errors >= MAX_CONSECUTIVE_ERRORS:
                    reason = f"oprită după {errors} erori la rând; ultima: {exc}"
                    self.stats.disabled_sources[source.name] = reason
                    self.log(f"[{source.name}] {reason}")
                    return
                continue
            done += 1
            for candidate in candidates:
                self._handle(candidate)
            if resume is not None:
                resume.write(f"{source.name}:{target.type}:{target.id}\n")
                resume.flush()
            if done % 100 == 0:
                self.log(
                    f"[{source.name}] {done} nume; potrivite {self.coverage.matched}, "
                    f"importate {self.stats.imported}"
                )
        for reason, count in source.stats.rejected.items():
            self.stats.skipped[f"{source.name}:{reason}"] = count

    def _handle(self, candidate: Candidate) -> None:
        key = import_key(candidate.provider, candidate.source_id)
        if key in self._seen:
            return
        self._seen.add(key)
        self.stats.found += 1
        rule = unwanted_title(candidate.title)
        if rule:
            self.stats.skip(f"title:{rule}")
            return
        if not self.dry_run and self.db[PHOTOS].count_documents({"import_key": key}, limit=1):
            self.stats.already_imported += 1
            return
        if candidate.target is not None and candidate.camera is None and candidate.subject is None:
            t = candidate.target
            links = [Link(t.type, t.id, 0.0, "name", t.label)]
        else:
            lon, lat = candidate.point
            links = targets.find_links(self.db, lon, lat)
        if not links:
            self.stats.unmatched += 1
            self.coverage.unmatched += 1
            return
        self.coverage.add(candidate.provider, links)
        if self.dry_run:
            return
        try:
            self._import(candidate, key, links)
        except (httpx.HTTPError, NetworkUnavailableError) as exc:
            self.stats.skip("download_failed")
            self.log(f"[{candidate.provider}] nu pot descărca {candidate.source_url}: {exc}")

    def _download(self, url: str) -> bytes:
        def get() -> bytes:
            response = self.http.get(url)
            response.raise_for_status()
            return response.content

        return with_retries(get)

    def _import(self, candidate: Candidate, key: str, links: list[Link]) -> None:
        assert self.store is not None
        settings = get_photo_settings()
        original = self._download(candidate.image_url)
        try:
            done = processing.process(
                original, max_bytes=settings.max_bytes, max_pixels=settings.max_pixels
            )
        except processing.RejectedError as exc:
            self.stats.skip(f"rejected:{exc.reason}")
            return
        if max(done.width, done.height) < MIN_SIDE_PX:
            self.stats.skip("too_small")
            return
        photo_id = import_photo_id(candidate.provider, candidate.source_id)
        for name, data in done.variants.items():
            self.store.put(variant_key(photo_id, name), data)
        doc = self._document(photo_id, key, candidate, links, sum(map(len, done.variants.values())))
        try:
            self.db[PHOTOS].insert_one(doc)
        except DuplicateKeyError:
            self.stats.already_imported += 1
            return
        self.stats.imported += 1

    @staticmethod
    def _document(
        photo_id: uuid.UUID, key: str, c: Candidate, links: list[Link], size_bytes: int
    ) -> Document:
        main = targets.primary_link(links)
        now = m.now()
        stamp = now.replace(microsecond=now.microsecond // 1000 * 1000)

        def point(coords: tuple[float, float] | None) -> Document | None:
            return {"type": "Point", "coordinates": list(coords)} if coords else None

        return {
            "_id": photo_id,
            "author_id": IMPORT_AUTHOR_ID,
            "upload_id": photo_id,
            "target_type": main.type,
            "target_id": main.id,
            "status": "pending_review",  # the moderation queue decides; never public directly
            "rejected_reason": None,
            "source": "import",
            "size_bytes": size_bytes,
            "import_key": key,
            "caption": c.title[:300] if c.title else None,
            "alt_text": None,
            "location": point(c.camera),
            "subject_location": point(c.subject),
            "heading": c.heading,
            "taken_at": c.taken_at,
            "credit": {
                "provider": c.provider,
                "source_id": c.source_id,
                "source_url": c.source_url,
                "author": c.author,
                "author_url": c.author_url,
                "license": c.license.label,
                "license_url": c.license.url,
            },
            "links": [
                {
                    "type": link.type,
                    "id": link.id,
                    "distance_m": round(link.distance_m, 1),
                    "via": link.via,
                }
                for link in sorted(links, key=lambda link: (link.type, link.distance_m))
            ],
            "created_at": stamp,
            "updated_at": now,
        }

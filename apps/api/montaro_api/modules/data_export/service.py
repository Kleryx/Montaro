"""Requesting, building, listing and expiring personal data exports.

Nothing here logs e-mail addresses, file names from modules or the contents of the archive.
"""

import io
import json
import logging
import posixpath
import uuid
import zipfile
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
from typing import Any

from redis.asyncio import Redis

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import render_email, send_email
from montaro_api.core.registry import collect_exporters
from montaro_api.core.storage import storage
from montaro_api.modules.data_export.schema import DATA_EXPORTS
from montaro_api.modules.data_export.schemas import ExportItem, ExportList, ExportQueued
from montaro_api.modules.data_export.settings import get_data_export_settings

log = logging.getLogger(__name__)

Enqueue = Callable[[str, str], Awaitable[None]]

JOB_NAME = "build_data_export"
PROFILE_FIELDS = ("email", "display_name", "locale", "created_at", "email_verified_at")

SUBJECTS = {
    "export_ready": {"ro": "Exportul datelor tale este gata", "en": "Your data export is ready"},
    "export_failed": {"ro": "Exportul datelor nu a reușit", "en": "Your data export failed"},
}

README = {
    "ro": (
        "Exportul datelor tale din Montaro\n\n"
        "profile.json: datele contului tău (fără parolă).\n"
        "<modul>.json: datele fiecărui modul al aplicației.\n"
        "<modul>/: fișierele atașate datelor (de exemplu GPX), dacă există.\n"
        "Datele sunt în format JSON, citibil și reutilizabil.\n"
    ),
    "en": (
        "Your Montaro data export\n\n"
        "profile.json: your account data (without password).\n"
        "<module>.json: the data of each application module.\n"
        "<module>/: files attached to the data (for example GPX), if any.\n"
        "The data is in JSON, readable and reusable.\n"
    ),
}


def _locale(user: Document) -> str:
    locale = user.get("locale")
    return str(locale) if locale in m.USER_LOCALES else "ro"


def _json(data: Any) -> bytes:
    return json.dumps(data, ensure_ascii=False, indent=2, default=_default).encode()


def _default(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat().replace("+00:00", "Z")
    if isinstance(value, uuid.UUID):
        return str(value)
    raise TypeError(f"not serializable: {type(value).__name__}")


def _safe_name(name: str) -> str:
    """A relative path inside the module folder; anything that could leave it is refused."""
    normal = posixpath.normpath(name)
    if not name or normal.startswith(("/", "..")) or "\\" in name or normal == ".":
        raise ValueError("unsafe file name")
    return normal


async def request_export(
    db: Database, redis: Redis, enqueue: Enqueue, user_id: uuid.UUID
) -> ExportQueued:
    settings = get_data_export_settings()
    window = timedelta(hours=settings.rate_limit_hours)
    lock = f"lock:data_export:{user_id}"
    if not await redis.set(lock, "1", nx=True, ex=10):
        raise _rate_limited(window)
    try:
        # A failed export does not use up the allowance: the user is told to try again.
        recent = await db[DATA_EXPORTS].find_one(
            {
                "user_id": user_id,
                "status": {"$ne": "failed"},
                "created_at": {"$gt": m.now() - window},
            },
            sort=[("created_at", -1)],
        )
        if recent is not None:
            raise _rate_limited(window - (m.now() - recent["created_at"]))
        doc = {
            "_id": uuid.uuid4(),
            "user_id": user_id,
            "status": "queued",
            "created_at": m.now(),
            "finished_at": None,
            "expires_at": None,
            "s3_key": None,
            "error": None,
        }
        await db[DATA_EXPORTS].insert_one(doc)
        try:
            await enqueue(JOB_NAME, str(doc["_id"]))
        except Exception as exc:
            await db[DATA_EXPORTS].delete_one({"_id": doc["_id"]})
            raise AppError("provider_unavailable", 503, "The job queue is unavailable.") from exc
        return ExportQueued(export_id=str(doc["_id"]), status="queued")
    finally:
        await redis.delete(lock)


def _rate_limited(wait: timedelta) -> AppError:
    return AppError(
        "export_rate_limited",
        429,
        "One export every 24 hours.",
        headers={"Retry-After": str(max(int(wait.total_seconds()), 1))},
    )


async def list_exports(db: Database, user_id: uuid.UUID) -> ExportList:
    now = m.now()
    bucket = storage("exports")
    items = []
    async for doc in db[DATA_EXPORTS].find({"user_id": user_id}).sort("created_at", -1):
        status = doc["status"]
        expires_at = doc.get("expires_at")
        if status == "ready" and expires_at is not None and expires_at <= now:
            status = "expired"  # the cleanup job has not run yet
        url = None
        if status == "ready" and expires_at is not None:
            url = await bucket.presign_get(doc["s3_key"], int((expires_at - now).total_seconds()))
        items.append(
            ExportItem(
                id=str(doc["_id"]),
                status=status,
                created_at=doc["created_at"],
                expires_at=expires_at,
                download_url=url,
            )
        )
    return ExportList(items=items)


async def build_archive(db: Database, user: Document) -> bytes:
    """Raises `ModuleExportError` naming the first module that fails."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        profile = {k: user.get(k) for k in PROFILE_FIELDS}
        profile["id"] = user["_id"]
        archive.writestr("profile.json", _json(profile))
        archive.writestr("README.txt", f"{README['ro']}\n---\n\n{README['en']}")
        for module, export in sorted(collect_exporters().items()):
            try:
                data = dict(await export(db, user["_id"]))
                files = data.pop("_files", {})
                archive.writestr(f"{module}.json", _json(data))
                for name, content in files.items():
                    archive.writestr(f"{module}/{_safe_name(name)}", content)
            except Exception as exc:
                raise ModuleExportError(module) from exc
    return out.getvalue()


class ModuleExportError(Exception):
    def __init__(self, module: str) -> None:
        super().__init__(module)
        self.module = module


async def _notify(user: Document, name: str, context: dict[str, Any]) -> None:
    locale = _locale(user)
    html, text = render_email("data_export", name, locale, context)
    try:
        await send_email(user["email"], SUBJECTS[name][locale], html, text)
    except Exception:
        log.exception("data export e-mail %s was not sent", name)


async def build_export(db: Database, export_id: uuid.UUID) -> str:
    """The job: returns the final status. Only a queued export is built."""
    claimed = await db[DATA_EXPORTS].find_one_and_update(
        {"_id": export_id, "status": "queued"}, {"$set": {"status": "running"}}
    )
    if claimed is None:
        return "skipped"
    user = await db[m.USERS].find_one({"_id": claimed["user_id"]})
    if user is None:
        await db[DATA_EXPORTS].delete_one({"_id": export_id})
        return "skipped"
    web = f"{get_settings().web_url.rstrip('/')}/account/data"
    try:
        archive = await build_archive(db, user)
        key = f"exports/{user['_id']}/{export_id}.zip"
        await storage("exports").put(key, archive, "application/zip")
    except Exception as exc:
        error = exc.module if isinstance(exc, ModuleExportError) else "storage"
        log.error("data export %s failed in %s", export_id, error, exc_info=exc)
        await db[DATA_EXPORTS].update_one(
            {"_id": export_id},
            {"$set": {"status": "failed", "error": error, "finished_at": m.now()}},
        )
        await _notify(user, "export_failed", {"url": web})
        return "failed"
    now = m.now()
    expires_at = now + timedelta(days=get_data_export_settings().retention_days)
    await db[DATA_EXPORTS].update_one(
        {"_id": export_id},
        {"$set": {"status": "ready", "s3_key": key, "finished_at": now, "expires_at": expires_at}},
    )
    await _notify(user, "export_ready", {"url": web, "expires": expires_at.date().isoformat()})
    return "ready"


async def cleanup_expired(db: Database) -> int:
    """Deletes the files of expired archives and marks them `expired`; returns how many."""
    bucket = storage("exports")
    count = 0
    async for doc in db[DATA_EXPORTS].find({"status": "ready", "expires_at": {"$lte": m.now()}}):
        try:
            await bucket.delete(doc["s3_key"])
        except AppError:
            log.exception("expired export %s could not be removed; retried tomorrow", doc["_id"])
            continue
        await db[DATA_EXPORTS].update_one(
            {"_id": doc["_id"]}, {"$set": {"status": "expired", "s3_key": None}}
        )
        count += 1
    return count

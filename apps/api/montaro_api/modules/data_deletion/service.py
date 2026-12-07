"""Scheduling, cancelling and running account deletions. Nothing here logs e-mail addresses.

MongoDB in Montaro runs without a replica set, so there is no multi-collection transaction (and
the modules' `delete_user_data(db, user_id)` take no session). The equivalent used here: every
module deleter is idempotent, the user document is removed only after all of them succeeded, and
a failed user is retried by the next daily run, which calls every deleter again.
"""

import uuid
from datetime import datetime, timedelta
from typing import Any

from pymongo import ReturnDocument

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.core.mail import render_email, send_email
from montaro_api.core.registry import DeleteFunction, collect_deleters
from montaro_api.modules.auth import crypto
from montaro_api.modules.auth.service import revoke_all_sessions, utc_text
from montaro_api.modules.data_deletion.schema import DELETION_ATTEMPTS
from montaro_api.modules.data_deletion.settings import get_deletion_settings

GRACE_PERIOD = timedelta(days=30)
OPS_ALERT_AFTER = 3
ERROR_MAX = 500

SUBJECTS = {
    "deletion_scheduled": {
        "ro": "Contul tău Montaro va fi șters",
        "en": "Your Montaro account will be deleted",
    },
    "deletion_failed": {
        "ro": "Ștergerea unui cont Montaro eșuează",
        "en": "Deleting a Montaro account keeps failing",
    },
}

log = get_logger("montaro.data_deletion")


class ModuleDeletionError(Exception):
    """A module's `delete_user_data` failed; the message names the module and the error type."""

    def __init__(self, module: str, cause: Exception) -> None:
        super().__init__(f"{module}: {type(cause).__name__}")
        self.module = module


def iso(moment: datetime) -> str:
    return moment.isoformat().replace("+00:00", "Z")


def invalid_credentials() -> AppError:
    return AppError("invalid_credentials", 401, "The confirmation is not valid.")


def check_confirmation(user: Document, password: str | None, confirm_email: str | None) -> None:
    """The password for accounts that have one; the account's address for those without."""
    password_hash = user.get("password_hash")
    if password_hash:
        if not password or not crypto.verify_password(password_hash, password):
            raise invalid_credentials()
        return
    if not confirm_email or confirm_email.strip().lower() != user["email_lower"]:
        raise invalid_credentials()


async def send_template(to: str, name: str, locale: str, context: dict[str, Any]) -> None:
    html, text = render_email("data_deletion", name, locale, context)
    await send_email(to, SUBJECTS[name][locale], html, text)


async def schedule_deletion(
    db: Database, user_id: uuid.UUID, password: str | None, confirm_email: str | None
) -> datetime:
    """Schedules the deletion in 30 days, e-mails the owner and revokes every session.

    If the e-mail cannot be sent, nothing is scheduled and the error reaches the caller.
    """
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None or user.get("deleted_at") is not None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("deletion_scheduled_at") is not None:
        raise already_scheduled()
    check_confirmation(user, password, confirm_email)
    when = m.now() + GRACE_PERIOD
    # MongoDB keeps milliseconds: the answer then shows exactly the stored date.
    when = when.replace(microsecond=when.microsecond // 1000 * 1000)
    claimed = await db[m.USERS].update_one(
        {"_id": user_id, "deletion_scheduled_at": None},
        {"$set": m.touch({"deletion_scheduled_at": when})},
    )
    if claimed.modified_count != 1:
        raise already_scheduled()
    locale = user["locale"]
    try:
        await send_template(
            user["email"],
            "deletion_scheduled",
            locale,
            {"deletion_at": utc_text(when, locale), "web_url": get_settings().web_url.rstrip("/")},
        )
    except Exception:
        await db[m.USERS].update_one(
            {"_id": user_id, "deletion_scheduled_at": when},
            {"$set": m.touch({"deletion_scheduled_at": None})},
        )
        raise
    await revoke_all_sessions(db, user_id)
    return when


def already_scheduled() -> AppError:
    return AppError("deletion_already_scheduled", 409, "The account deletion is already scheduled.")


async def cancel_deletion(db: Database, user_id: uuid.UUID) -> None:
    """Clears the scheduled deletion. Doing it when nothing is scheduled changes nothing."""
    await db[m.USERS].update_one(
        {"_id": user_id, "deletion_scheduled_at": {"$ne": None}},
        {"$set": m.touch({"deletion_scheduled_at": None})},
    )
    await db[DELETION_ATTEMPTS].delete_one({"_id": user_id})


async def erase_user(
    db: Database, user_id: uuid.UUID, deleters: dict[str, DeleteFunction], now: datetime
) -> bool:
    """Runs every module's deleter, then removes the user.

    Returns False if the user cancelled in the meantime (the user document is then kept). A
    failing deleter raises `ModuleDeletionError`.
    """
    for module, delete_user_data in sorted(deleters.items()):
        try:
            await delete_user_data(db, user_id)
        except Exception as exc:
            raise ModuleDeletionError(module, exc) from exc
    removed = await db[m.USERS].delete_one({"_id": user_id, "deletion_scheduled_at": {"$lte": now}})
    if removed.deleted_count != 1:
        return False
    # What a foreign key with ON DELETE did in the former SQL schema.
    await db[m.USER_ROLES].delete_many({"user_id": user_id})
    await db[m.AUDIT_LOG].update_many({"actor_id": user_id}, {"$set": {"actor_id": None}})
    await db[DELETION_ATTEMPTS].delete_one({"_id": user_id})
    return True


async def record_failure(db: Database, user_id: uuid.UUID, error: str, now: datetime) -> None:
    attempt = await db[DELETION_ATTEMPTS].find_one_and_update(
        {"_id": user_id},
        {
            "$inc": {"failures": 1},
            "$set": {"last_attempt_at": now, "last_error": error[:ERROR_MAX]},
            "$setOnInsert": {"ops_notified_at": None},
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    if attempt is None or attempt["failures"] < OPS_ALERT_AFTER or attempt["ops_notified_at"]:
        return
    ops_email = get_deletion_settings().ops_email
    if not ops_email:
        log.error("deletion_ops_email_missing", user_id=str(user_id), failures=attempt["failures"])
        return
    try:
        await send_template(
            ops_email,
            "deletion_failed",
            "ro",
            {"user_id": str(user_id), "failures": attempt["failures"], "error": error[:ERROR_MAX]},
        )
    except AppError:
        log.error("deletion_ops_email_failed", user_id=str(user_id))
        return  # retried on the next run, since ops_notified_at stays empty
    await db[DELETION_ATTEMPTS].update_one({"_id": user_id}, {"$set": {"ops_notified_at": now}})


async def run_due_deletions(
    db: Database,
    deleters: dict[str, DeleteFunction] | None = None,
    now: datetime | None = None,
) -> dict[str, int]:
    """Deletes every user whose deletion date has passed; a failing user does not stop the rest."""
    now = now or m.now()
    deleters = collect_deleters() if deleters is None else deleters
    due = (
        await db[m.USERS]
        .find({"deletion_scheduled_at": {"$ne": None, "$lte": now}}, projection={"_id": 1})
        .to_list(None)
    )
    stats = {"deleted": 0, "failed": 0}
    for row in due:
        user_id = row["_id"]
        try:
            if await erase_user(db, user_id, deleters, now):
                stats["deleted"] += 1
        except ModuleDeletionError as exc:  # the user is kept and retried on the next run
            stats["failed"] += 1
            log.error("deletion_failed", user_id=str(user_id), error=str(exc))
            await record_failure(db, user_id, str(exc), now)
    return stats

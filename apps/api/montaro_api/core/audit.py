"""Audit log entries. Only an IP prefix is stored (/24 for IPv4, /48 for IPv6).

The log is append-only: this module only inserts. The former SQL trigger that blocked updates
and recent deletes has no MongoDB equivalent, so no code may update or delete entries, except
clearing `actor_id` (`forget_actor`) and removing entries older than `RETENTION_DAYS`.
"""

import ipaddress
import uuid
from datetime import timedelta
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document

RETENTION_DAYS = 730


def ip_prefix(ip: str | None) -> str | None:
    if not ip:
        return None
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return None
    prefix = 24 if address.version == 4 else 48
    return str(ipaddress.ip_network(f"{address}/{prefix}", strict=False))


async def record_audit(
    db: Database,
    actor_id: uuid.UUID | None,
    action: str,
    target_type: str | None,
    target_id: str | None,
    before: dict[str, Any] | None,
    after: dict[str, Any] | None,
    ip: str | None,
) -> Document:
    entry = m.new_document(
        m.AUDIT_LOG,
        actor_id=actor_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        before=before,
        after=after,
        ip_prefix=ip_prefix(ip),
    )
    result = await db[m.AUDIT_LOG].insert_one(entry)
    entry["_id"] = result.inserted_id
    return entry


async def forget_actor(db: Database, actor_id: uuid.UUID) -> None:
    """Account deletion: entries stay, without the link to the user."""
    await db[m.AUDIT_LOG].update_many({"actor_id": actor_id}, {"$set": {"actor_id": None}})


async def purge_expired(db: Database) -> int:
    """Removes entries older than the retention period; newer entries are never deleted."""
    cutoff = m.now() - timedelta(days=RETENTION_DAYS)
    result = await db[m.AUDIT_LOG].delete_many({"created_at": {"$lt": cutoff}})
    return result.deleted_count

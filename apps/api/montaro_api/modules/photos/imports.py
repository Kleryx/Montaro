"""Imported photos (#747): the author id they carry, their stable ids and bulk approval.

Imports enter the moderation queue as `pending_review`; an editor approves them in bulk for a
trail, a place or an area, and can still hide any single photo (`PhotoModeration.hide`).
"""

import uuid

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.photos.schema import PHOTOS

# Imported photos have no Montaro user as author; the real author is in `credit`.
IMPORT_AUTHOR_ID = uuid.UUID(int=0)
_NAMESPACE = uuid.UUID("5f0c8a52-3d0e-4b7e-9d0e-6d0d7a1b0747")


def import_key(provider: str, source_id: str) -> str:
    return f"{provider}:{source_id}"


def import_photo_id(provider: str, source_id: str) -> uuid.UUID:
    """The same source photo always gets the same id, so a repeated import writes the same files."""
    return uuid.uuid5(_NAMESPACE, import_key(provider, source_id))


async def approve_imported(db: Database, target_type: str, target_id: uuid.UUID) -> int:
    """Makes visible the imported photos waiting for review that are linked to the target."""
    result = await db[PHOTOS].update_many(
        {
            "source": "import",
            "status": "pending_review",
            "links": {"$elemMatch": {"type": target_type, "id": target_id}},
        },
        {"$set": {"status": "visible", "rejected_reason": None, "updated_at": m.now()}},
    )
    return int(result.modified_count)

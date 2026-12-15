"""Account deletion: the applications and the attestation files go with the account."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.guide_applications import service
from montaro_api.modules.guide_applications.schema import GUIDE_APPLICATIONS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    docs = [d async for d in db[GUIDE_APPLICATIONS].find({"user_id": user_id})]
    await service.remove_files(docs)
    await db[GUIDE_APPLICATIONS].delete_many({"user_id": user_id})
    await db[GUIDE_APPLICATIONS].update_many({"decided_by": user_id}, {"$set": {"decided_by": None}})

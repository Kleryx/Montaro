"""Account deletion: the user's archives are removed from storage, then their records."""

import uuid

from montaro_api.core.db import Database
from montaro_api.core.storage import storage
from montaro_api.modules.data_export.schema import DATA_EXPORTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    exports = storage("exports")
    async for doc in db[DATA_EXPORTS].find({"user_id": user_id, "s3_key": {"$ne": None}}):
        await exports.delete(doc["s3_key"])
    await db[DATA_EXPORTS].delete_many({"user_id": user_id})

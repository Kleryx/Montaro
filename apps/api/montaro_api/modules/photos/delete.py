"""Account deletion: photos, their S3 objects and upload records are removed."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.photos import service
from montaro_api.modules.photos.schema import PHOTO_UPLOADS, PHOTOS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    async for photo in db[PHOTOS].find({"author_id": user_id}):
        await service.delete_photo_objects(photo)
    # Uploads that never became photos may still have an original in the bucket.
    async for upload in db[PHOTO_UPLOADS].find({"user_id": user_id}):
        await service.media().delete(service.upload_key(upload["_id"]))
    await db[PHOTOS].delete_many({"author_id": user_id})
    await db[PHOTO_UPLOADS].delete_many({"user_id": user_id})

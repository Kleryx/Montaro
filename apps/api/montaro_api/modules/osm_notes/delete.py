"""Account deletion: Montaro forgets which notes the user sent. The notes stay on OpenStreetMap,
anonymous and public; Montaro cannot remove them."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.osm_notes.schema import OSM_NOTES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    await db[OSM_NOTES].delete_many({"user_id": user_id})

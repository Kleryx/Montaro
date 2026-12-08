"""Account deletion: revoke at each provider, then drop the connections and import records."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.integrations import service
from montaro_api.modules.integrations.registry import discover
from montaro_api.modules.integrations.schema import INTEGRATION_CONNECTIONS, INTEGRATION_IMPORTS


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    providers = discover()
    async for doc in db[INTEGRATION_CONNECTIONS].find({"user_id": user_id}):
        await service.revoke_and_delete(db, providers.get(doc["provider"]), doc)
    await db[INTEGRATION_IMPORTS].delete_many({"user_id": user_id})

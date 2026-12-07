"""Account deletion: the linked identities go with the account (the old `ON DELETE CASCADE`).

Apple requires the refresh token to be revoked when the account is deleted. A revocation that
fails raises, so the deletion is retried (see `data_deletion`) and no token is left unrevoked.
"""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.oauth import providers, tokens
from montaro_api.modules.oauth.schema import OAUTH_IDENTITIES
from montaro_api.modules.oauth.settings import get_oauth_settings


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    rows = (
        await db[OAUTH_IDENTITIES]
        .find(
            {
                "user_id": user_id,
                "provider": providers.APPLE.name,
                "refresh_token_enc": {"$ne": None},
            }
        )
        .to_list(None)
    )
    for row in rows:
        settings = get_oauth_settings()
        await providers.revoke_apple_token(
            settings, tokens.decrypt(settings, row["refresh_token_enc"])
        )
        await db[OAUTH_IDENTITIES].update_one(
            {"_id": row["_id"]}, {"$set": {"refresh_token_enc": None}}
        )
    await db[OAUTH_IDENTITIES].delete_many({"user_id": user_id})

"""Account deletion: the user's posts (with the comments, reactions and saves on them), comments,
reactions, follows (both ways), friendships and friend requests, saves and chat messages (with the direct chats) go. Counters on other people's posts and comments go
down by what the user added."""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.community import (
    clubs,
    friends,
    messages,
    partners,
    profiles,
    safety,
    service,
    thanks,
)
from montaro_api.modules.community.schema import COMMENTS, FOLLOWS, POSTS, REACTIONS, SAVES


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    for post_id in await db[POSTS].distinct("_id", {"author_id": user_id}):
        await service.delete_post_by_id(db, post_id)
    # Comments on other people's posts (replies to them go with them).
    for comment_id in await db[COMMENTS].distinct("_id", {"author_id": user_id}):
        await service.delete_comment_by_id(db, comment_id)
    # Reactions on other people's posts and comments: the counters go down.
    collections = {"post": POSTS, "comment": COMMENTS}
    async for reaction in db[REACTIONS].find({"user_id": user_id}):
        removed = await db[REACTIONS].delete_one({"_id": reaction["_id"]})
        if removed.deleted_count:
            field = f"reaction_counts.{reaction['kind']}"
            await db[collections[reaction["target_type"]]].update_one(
                {"_id": reaction["target_id"], field: {"$gt": 0}}, {"$inc": {field: -1}}
            )
    await db[SAVES].delete_many({"user_id": user_id})
    await db[FOLLOWS].delete_many(
        {"$or": [{"follower_id": user_id}, {"followee_id": user_id}]}
    )
    await clubs.delete_user_data(db, user_id)
    await friends.delete_user_data(db, user_id)
    await messages.delete_user_data(db, user_id)
    await partners.delete_user_data(db, user_id)
    await thanks.delete_user_data(db, user_id)
    await safety.delete_user_data(db, user_id)
    await profiles.delete_profile_data(db, user_id)

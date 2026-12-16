"""Community notifications (issue #1341) on top of the existing `notifications` service.

Every kind starts with `community_`, so the person's `community_replies` preference and the
channels they chose apply. Nothing is sent to the author of the action, to somebody who blocked
or is blocked by them, or to somebody who muted the post, the person or the club. A delivery
problem never fails the action that caused it: it is logged by `notify` and swallowed here.
"""

import uuid
from typing import Any

import structlog

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.community import safety
from montaro_api.modules.notifications.service import notify

log = structlog.get_logger(__name__)


async def _name(db: Database, user_id: uuid.UUID) -> str:
    user = await db[m.USERS].find_one({"_id": user_id}, {"display_name": 1})
    return str(user["display_name"]) if user and user.get("display_name") else ""


async def _send(
    db: Database,
    recipient_id: uuid.UUID,
    actor_id: uuid.UUID,
    kind: str,
    title: dict[str, str],
    body: dict[str, str],
    url: str,
    *,
    post_id: uuid.UUID | None = None,
    club_id: uuid.UUID | None = None,
    group_key: str | None = None,
) -> None:
    if recipient_id == actor_id:
        return
    try:
        if await safety.is_blocked_between(db, recipient_id, actor_id):
            return
        if await safety.is_muted(
            db, recipient_id, actor_id=actor_id, post_id=post_id, club_id=club_id
        ):
            return
        await notify(
            db, recipient_id, kind, title=title, body=body, url=url, group_key=group_key
        )
    except Exception:  # noqa: BLE001 - a notification must never break the action itself
        log.warning("community_notification_failed", kind=kind)


def _who(name: str, ro_fallback: str, en_fallback: str) -> tuple[str, str]:
    return (name or ro_fallback, name or en_fallback)


async def notify_reaction(
    db: Database, actor_id: uuid.UUID, post: dict[str, Any], target_type: str,
    target_author_id: uuid.UUID,
) -> None:  # fmt: skip
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    what_ro, what_en = (
        ("postarea ta", "your post") if target_type == "post" else ("comentariul tău", "your comment")
    )
    await _send(
        db, target_author_id, actor_id, "community_reaction",
        {"ro": "Reacție nouă", "en": "New reaction"},
        {"ro": f"{ro} a reacționat la {what_ro}.", "en": f"{en} reacted to {what_en}."},
        f"/community/posts/{post['_id']}",
        post_id=post["_id"], club_id=post.get("group_id"),
    )  # fmt: skip


async def notify_comment(
    db: Database, actor_id: uuid.UUID, post: dict[str, Any], parent_author_id: uuid.UUID | None
) -> None:
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    url = f"/community/posts/{post['_id']}"
    recipients = [(post["author_id"], "postarea ta", "your post")]
    if parent_author_id is not None and parent_author_id != post["author_id"]:
        recipients.append((parent_author_id, "comentariul tău", "your comment"))
    elif parent_author_id is not None:
        recipients = [(post["author_id"], "comentariul tău", "your comment")]
    for recipient_id, what_ro, what_en in recipients:
        await _send(
            db, recipient_id, actor_id, "community_comment",
            {"ro": "Comentariu nou", "en": "New comment"},
            {"ro": f"{ro} a comentat la {what_ro}.", "en": f"{en} commented on {what_en}."},
            url, post_id=post["_id"], club_id=post.get("group_id"),
        )  # fmt: skip


async def notify_follow(db: Database, actor_id: uuid.UUID, followee_id: uuid.UUID) -> None:
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    await _send(
        db, followee_id, actor_id, "community_follow",
        {"ro": "Urmăritor nou", "en": "New follower"},
        {"ro": f"{ro} te urmărește acum.", "en": f"{en} now follows you."},
        f"/community/users/{actor_id}",
    )  # fmt: skip


async def notify_join_request(
    db: Database, requester_id: uuid.UUID, recipient_id: uuid.UUID, club_id: uuid.UUID
) -> None:
    """For the club that receives a request to join. The clubs module calls this when it has
    such a request; `recipient_id` is the person who decides on it."""
    ro, en = _who(await _name(db, requester_id), "Cineva", "Someone")
    await _send(
        db, recipient_id, requester_id, "community_join_request",
        {"ro": "Cerere de alăturare", "en": "Request to join"},
        {"ro": f"{ro} vrea să se alăture clubului tău.", "en": f"{en} wants to join your club."},
        f"/community/clubs/{club_id}", club_id=club_id,
    )  # fmt: skip


async def notify_message(
    db: Database, actor_id: uuid.UUID, recipient_id: uuid.UUID, conv: dict[str, Any], kind: str
) -> None:
    """A new message in a chat. The text of the message is never part of the notification: it
    could be read on a locked screen or in an e-mail. A club chat honours the mute of the club."""
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    if kind == "join":
        body = {
            "ro": f"{ro} te întreabă dacă vii cu el/ea la un plan.",
            "en": f"{en} asks if you will join a plan.",
        }
        title = {"ro": "Vii cu mine?", "en": "Coming along?"}
    else:
        where_ro = f" în „{conv['title']}”" if conv.get("title") else ""
        where_en = f" in “{conv['title']}”" if conv.get("title") else ""
        body = {
            "ro": f"{ro} ți-a scris{where_ro}.",
            "en": f"{en} wrote to you{where_en}.",
        }
        title = {"ro": "Mesaj nou", "en": "New message"}
    await _send(
        db, recipient_id, actor_id, "community_message", title, body,
        f"/community/messages/{conv['_id']}", club_id=conv.get("club_id"),
        group_key=f"conversation:{conv['_id']}",
    )  # fmt: skip


async def notify_join_answer(
    db: Database, actor_id: uuid.UUID, recipient_id: uuid.UUID, conv: dict[str, Any], answer: str
) -> None:
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    said = {
        "yes": ("vine cu tine", "is coming with you"),
        "maybe": ("poate vine cu tine", "might come with you"),
        "no": ("nu poate veni", "cannot come"),
    }[answer]
    await _send(
        db, recipient_id, actor_id, "community_message",
        {"ro": "Răspuns la „Vii cu mine?”", "en": "Answer to “Coming along?”"},
        {"ro": f"{ro} {said[0]}.", "en": f"{en} {said[1]}."},
        f"/community/messages/{conv['_id']}", club_id=conv.get("club_id"),
    )  # fmt: skip


async def notify_friend_request(db: Database, actor_id: uuid.UUID, recipient_id: uuid.UUID) -> None:
    """A new friend request. Requests of one person are grouped in the inbox."""
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    await _send(
        db, recipient_id, actor_id, "community_friend_request",
        {"ro": "Cerere de prietenie", "en": "Friend request"},
        {"ro": f"{ro} vrea să fie prieten cu tine.", "en": f"{en} wants to be your friend."},
        "/community/friends", group_key="friend_requests",
    )  # fmt: skip


async def notify_friend_accepted(db: Database, actor_id: uuid.UUID, recipient_id: uuid.UUID) -> None:
    """The person who asked learns that the request was accepted."""
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    await _send(
        db, recipient_id, actor_id, "community_friend_accepted",
        {"ro": "Cerere acceptată", "en": "Request accepted"},
        {"ro": f"{ro} a acceptat cererea ta de prietenie.", "en": f"{en} accepted your friend request."},
        "/community/friends", group_key="friend_accepted",
    )  # fmt: skip

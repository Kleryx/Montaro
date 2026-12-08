"""Trail questions and answers: list, ask, answer, delete one's own.

Only `visible` entries are listed to others; a hidden one is still listed to its author. A hidden
question takes its answers with it. The badge of an answer comes from the verified roles of its
author (`user_roles`): a park admin of an area the trail is in, the keeper of a hut on the trail,
or a verified guide. A role that does not apply to this trail gives no badge.
"""

import uuid
from datetime import datetime, timedelta
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.logging import get_logger
from montaro_api.core.mail import render_email, send_email
from montaro_api.core.pagination import Cursor, PageParams, encode_cursor
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS
from montaro_api.modules.trail_qa.schemas import (
    Answer,
    AnswerIn,
    Author,
    Badge,
    Question,
    QuestionIn,
    QuestionPage,
)
from montaro_api.modules.trails.service import get_active_trail_by_slug

log = get_logger("montaro.trail_qa")

QUESTIONS_PER_DAY = 5
ANSWERS_PER_DAY = 20
# Strongest badge first: a user with several roles gets the first that applies.
BADGES: tuple[Badge, ...] = ("park_admin", "hut_keeper", "guide")

SUBJECTS = {
    "ro": "Cineva a răspuns la întrebarea ta pe Montaro",
    "en": "Someone answered your question on Montaro",
}


def _invalid(field: str, issue: str) -> AppError:
    return AppError(
        "validation_error",
        422,
        "The request is not valid.",
        {"fields": [{"field": field, "issue": issue}]},
    )


async def require_verified(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    if user.get("email_verified_at") is None:
        raise AppError("email_not_verified", 403, "Verify your email address first.")
    return user


async def _check_daily_limit(db: Database, collection: str, user_id: uuid.UUID, limit: int) -> None:
    since = m.now() - timedelta(days=1)
    recent = await db[collection].count_documents(
        {"user_id": user_id, "created_at": {"$gt": since}}
    )
    if recent >= limit:
        noun = "questions" if collection == QUESTIONS else "answers"
        raise AppError(
            "rate_limited", 429, f"At most {limit} {noun} per day.", headers={"Retry-After": "3600"}
        )


# --- badges and output -------------------------------------------------------------------------


async def badges_for(
    db: Database, trail_id: uuid.UUID, user_ids: set[uuid.UUID]
) -> dict[Any, Badge]:
    """The badge of each user for this trail; users without one are not in the result."""
    if not user_ids:
        return {}
    rows = [
        r
        async for r in db[m.USER_ROLES].find(
            {"user_id": {"$in": list(user_ids)}, "role": {"$in": list(BADGES)}}
        )
    ]
    if not rows:
        return {}
    area_ids = {
        a["area_id"] async for a in db[m.TRAIL_AREAS].find({"trail_id": trail_id}, {"area_id": 1})
    }
    poi_ids = {
        p["poi_id"] async for p in db[m.TRAIL_POIS].find({"trail_id": trail_id}, {"poi_id": 1})
    }
    held: dict[Any, set[str]] = {}
    for row in rows:
        role, scope_type, scope_id = row["role"], row.get("scope_type"), row.get("scope_id")
        applies = (
            (role == "park_admin" and scope_type == "area" and scope_id in area_ids)
            or (role == "hut_keeper" and scope_type == "poi" and scope_id in poi_ids)
            or (role == "guide" and scope_type is None)
        )
        if applies:
            held.setdefault(row["user_id"], set()).add(role)
    return {user: next(b for b in BADGES if b in roles) for user, roles in held.items()}


async def _names(db: Database, user_ids: set[uuid.UUID]) -> dict[Any, str]:
    return {
        u["_id"]: u.get("display_name") or ""
        async for u in db[m.USERS].find({"_id": {"$in": list(user_ids)}}, {"display_name": 1})
    }


def _answer(doc: Document, names: dict[Any, str], badges: dict[Any, Badge]) -> Answer:
    return Answer(
        id=str(doc["_id"]),
        author=Author(id=str(doc["user_id"]), display_name=names.get(doc["user_id"], "")),
        author_badge=badges.get(doc["user_id"]),
        text=doc["text"],
        created_at=doc["created_at"],
    )


async def to_questions(
    db: Database,
    trail_id: uuid.UUID,
    docs: list[Document],
    viewer_id: uuid.UUID | None,
) -> list[Question]:
    ids = [d["_id"] for d in docs]
    shown: Document = {"status": "visible"}
    if viewer_id is not None:
        shown = {"$or": [shown, {"user_id": viewer_id}]}
    answers = [
        a
        async for a in db[ANSWERS]
        .find({"$and": [{"question_id": {"$in": ids}}, shown]})
        .sort([("created_at", 1), ("_id", 1)])
    ]
    users = {d["user_id"] for d in docs} | {a["user_id"] for a in answers}
    names = await _names(db, users)
    badges = await badges_for(db, trail_id, {a["user_id"] for a in answers})
    by_question: dict[Any, list[Answer]] = {}
    for a in answers:
        by_question.setdefault(a["question_id"], []).append(_answer(a, names, badges))
    return [
        Question(
            id=str(d["_id"]),
            author=Author(id=str(d["user_id"]), display_name=names.get(d["user_id"], "")),
            text=d["text"],
            created_at=d["created_at"],
            answers=by_question.get(d["_id"], []),
        )
        for d in docs
    ]


def _after(cursor: Cursor) -> Document:
    try:
        last_id = uuid.UUID(cursor.id)
        value = datetime.fromisoformat(str(cursor.k))
    except ValueError as exc:
        raise _invalid("cursor", "invalid") from exc
    return {"$or": [{"created_at": {"$lt": value}}, {"created_at": value, "_id": {"$lt": last_id}}]}


# --- reads -------------------------------------------------------------------------------------


async def list_questions(
    db: Database, slug: str, page: PageParams, viewer_id: uuid.UUID | None
) -> QuestionPage:
    trail = await get_active_trail_by_slug(db, slug)
    shown: Document = {"status": "visible"}
    if viewer_id is not None:
        shown = {"$or": [shown, {"user_id": viewer_id}]}
    conditions: list[Document] = [{"trail_id": trail["_id"]}, shown]
    if page.cursor:
        conditions.append(_after(page.cursor))
    rows = [
        r
        async for r in db[QUESTIONS]
        .find({"$and": conditions})
        .sort([("created_at", -1), ("_id", -1)])
        .limit(page.limit + 1)
    ]
    has_more = len(rows) > page.limit
    rows = rows[: page.limit]
    next_cursor = None
    if has_more:
        last = rows[-1]
        next_cursor = encode_cursor(last["created_at"].isoformat(), last["_id"])
    return QuestionPage(
        items=await to_questions(db, trail["_id"], rows, viewer_id), next_cursor=next_cursor
    )


# --- writes ------------------------------------------------------------------------------------


async def ask(db: Database, user_id: uuid.UUID, slug: str, payload: QuestionIn) -> Question:
    await require_verified(db, user_id)
    trail = await get_active_trail_by_slug(db, slug)
    await _check_daily_limit(db, QUESTIONS, user_id, QUESTIONS_PER_DAY)
    doc: Document = {
        "_id": uuid.uuid4(),
        "trail_id": trail["_id"],
        "user_id": user_id,
        "text": payload.text,
        "status": "visible",
        "author_notified_at": None,
        "created_at": m.now(),
    }
    await db[QUESTIONS].insert_one(doc)
    return (await to_questions(db, trail["_id"], [doc], user_id))[0]


async def _visible_question(db: Database, question_id: uuid.UUID) -> Document:
    question = await db[QUESTIONS].find_one({"_id": question_id, "status": "visible"})
    if question is None:
        raise AppError("not_found", 404, "Question not found.")
    return question


async def answer(
    db: Database, user_id: uuid.UUID, question_id: uuid.UUID, payload: AnswerIn
) -> Answer:
    await require_verified(db, user_id)
    question = await _visible_question(db, question_id)
    trail_doc = await db[m.TRAILS].find_one({"_id": question["trail_id"]})
    if trail_doc is None:
        raise AppError("not_found", 404, "Question not found.")
    trail = await get_active_trail_by_slug(db, trail_doc["slug"])
    await _check_daily_limit(db, ANSWERS, user_id, ANSWERS_PER_DAY)
    doc: Document = {
        "_id": uuid.uuid4(),
        "question_id": question_id,
        "trail_id": trail["_id"],
        "user_id": user_id,
        "text": payload.text,
        "status": "visible",
        "created_at": m.now(),
    }
    await db[ANSWERS].insert_one(doc)
    if question["user_id"] != user_id:
        await _notify_first_answer(db, question, trail)
    names = await _names(db, {user_id})
    badges = await badges_for(db, trail["_id"], {user_id})
    return _answer(doc, names, badges)


async def _notify_first_answer(db: Database, question: Document, trail: Document) -> None:
    """Mails the author of the question once, at the first answer of somebody else.

    The flag is claimed atomically, so two concurrent answers send one e-mail; if sending fails
    the flag is released and the next answer tries again. The answer itself is never lost."""
    claimed = await db[QUESTIONS].find_one_and_update(
        {"_id": question["_id"], "author_notified_at": None},
        {"$set": {"author_notified_at": m.now()}},
    )
    if claimed is None:
        return
    author = await db[m.USERS].find_one({"_id": question["user_id"]})
    if author is None or author.get("deleted_at") is not None or not author.get("email"):
        return
    locale = author["locale"] if author.get("locale") in SUBJECTS else "ro"
    context = {
        "display_name": author["display_name"],
        "trail_name": trail.get("name") or trail["slug"],
        "trail_url": f"{get_settings().web_url}/{locale}/trails/{trail['slug']}#trail-qa",
    }
    html, text = render_email("trail_qa", "new_answer", locale, context)
    try:
        await send_email(author["email"], SUBJECTS[locale], html, text)
    except AppError:
        log.warning("question_answer_email_failed", question_id=str(question["_id"]))
        await db[QUESTIONS].update_one(
            {"_id": question["_id"]}, {"$set": {"author_notified_at": None}}
        )


async def delete_question_by_id(db: Database, question_id: uuid.UUID) -> None:
    await db[ANSWERS].delete_many({"question_id": question_id})
    await db[QUESTIONS].delete_one({"_id": question_id})


async def delete_own_question(db: Database, user_id: uuid.UUID, question_id: uuid.UUID) -> None:
    """Works on retired trails too, so users can always remove what they wrote."""
    question = await db[QUESTIONS].find_one({"_id": question_id}, {"user_id": 1})
    if question is None:
        raise AppError("not_found", 404, "Question not found.")
    if question["user_id"] != user_id:
        raise AppError("forbidden", 403, "You can only delete your own questions.")
    await delete_question_by_id(db, question_id)


async def delete_own_answer(db: Database, user_id: uuid.UUID, answer_id: uuid.UUID) -> None:
    found = await db[ANSWERS].find_one({"_id": answer_id}, {"user_id": 1})
    if found is None:
        raise AppError("not_found", 404, "Answer not found.")
    if found["user_id"] != user_id:
        raise AppError("forbidden", 403, "You can only delete your own answers.")
    await db[ANSWERS].delete_one({"_id": answer_id})

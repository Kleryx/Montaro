"""Personal data export: the user's questions and answers."""

import uuid
from typing import Any

from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS


def _iso(value: Any) -> str:
    return str(value.isoformat().replace("+00:00", "Z"))


async def export_user_data(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    questions = [q async for q in db[QUESTIONS].find({"user_id": user_id}).sort("created_at", 1)]
    answers = [a async for a in db[ANSWERS].find({"user_id": user_id}).sort("created_at", 1)]
    trail_ids = {q["trail_id"] for q in questions} | {a["trail_id"] for a in answers}
    slugs = {
        t["_id"]: t["slug"]
        async for t in db[m.TRAILS].find({"_id": {"$in": list(trail_ids)}}, {"slug": 1})
    }
    return {
        "questions": [
            {
                "id": str(q["_id"]),
                "trail_id": str(q["trail_id"]),
                "trail_slug": slugs.get(q["trail_id"]),
                "text": q["text"],
                "status": q["status"],
                "created_at": _iso(q["created_at"]),
            }
            for q in questions
        ],
        "answers": [
            {
                "id": str(a["_id"]),
                "question_id": str(a["question_id"]),
                "trail_id": str(a["trail_id"]),
                "trail_slug": slugs.get(a["trail_id"]),
                "text": a["text"],
                "status": a["status"],
                "created_at": _iso(a["created_at"]),
            }
            for a in answers
        ],
    }

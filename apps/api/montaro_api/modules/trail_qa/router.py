"""Trail questions and answers: list, ask, answer and delete one's own."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from montaro_api.core.db import Database, get_db
from montaro_api.core.pagination import PageParams, page_params
from montaro_api.core.security import CurrentUser, get_current_user, get_current_user_optional
from montaro_api.modules.trail_qa import service
from montaro_api.modules.trail_qa.schemas import (
    Answer,
    AnswerIn,
    Question,
    QuestionIn,
    QuestionPage,
)

router = APIRouter(tags=["trail_qa"])

Db = Annotated[Database, Depends(get_db)]
User = Annotated[CurrentUser, Depends(get_current_user)]


@router.get("/trails/{slug}/questions", response_model=QuestionPage)
async def list_(
    slug: str,
    db: Db,
    page: Annotated[PageParams, Depends(page_params)],
    viewer: Annotated[CurrentUser | None, Depends(get_current_user_optional)],
) -> QuestionPage:
    return await service.list_questions(db, slug, page, viewer.id if viewer else None)


@router.post("/trails/{slug}/questions", response_model=Question, status_code=201)
async def ask(slug: str, payload: QuestionIn, db: Db, current: User) -> Question:
    return await service.ask(db, current.id, slug, payload)


@router.post("/questions/{question_id}/answers", response_model=Answer, status_code=201)
async def answer(question_id: uuid.UUID, payload: AnswerIn, db: Db, current: User) -> Answer:
    return await service.answer(db, current.id, question_id, payload)


@router.delete("/questions/{question_id}", status_code=204)
async def delete_question(question_id: uuid.UUID, db: Db, current: User) -> Response:
    await service.delete_own_question(db, current.id, question_id)
    return Response(status_code=204)


@router.delete("/answers/{answer_id}", status_code=204)
async def delete_answer(answer_id: uuid.UUID, db: Db, current: User) -> Response:
    await service.delete_own_answer(db, current.id, answer_id)
    return Response(status_code=204)

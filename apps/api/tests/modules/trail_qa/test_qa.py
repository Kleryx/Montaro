"""GET/POST /api/v1/trails/{slug}/questions, POST /api/v1/questions/{id}/answers and the deletes:
creation, listing with badges, validation, e-mail verification, daily limits, the single e-mail to
the author, visibility of hidden entries, export and account deletion."""

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database
from montaro_api.core.mail import OutgoingEmail
from montaro_api.modules.trail_qa.delete import delete_user_data
from montaro_api.modules.trail_qa.export import export_user_data
from montaro_api.modules.trail_qa.schema import ANSWERS, QUESTIONS
from montaro_api.modules.trail_qa.service import ANSWERS_PER_DAY, QUESTIONS_PER_DAY
from tests.factories import area_factory, poi_factory, trail_factory, user_factory

from .conftest import (
    LoginAs,
    answer_row,
    answers_url,
    as_user,
    ask,
    grant,
    question_row,
    questions_url,
    verified_user,
)

pytestmark = pytest.mark.usefixtures("db")


def code(response: Any) -> str:
    return str(response.json()["error"]["code"])


async def answer(client: AsyncClient, question_id: Any, text: str = "Da, curge tot anul."):
    return await client.post(answers_url(question_id), json={"text": text})


# --- create and list ---------------------------------------------------------------------------


async def test_ask_creates_and_lists_the_question(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as, display_name="Ana Pop")
    trail = await trail_factory(db)
    created = await ask(client, trail["slug"], "  Mai e apă la izvorul de sub cabană?  ")
    assert set(created) == {"id", "author", "text", "created_at", "answers"}
    assert created["author"] == {"id": str(user["_id"]), "display_name": "Ana Pop"}
    assert created["text"] == "Mai e apă la izvorul de sub cabană?"
    assert created["answers"] == []

    page = (await client.get(questions_url(trail["slug"]))).json()
    assert [q["id"] for q in page["items"]] == [created["id"]]
    assert page["next_cursor"] is None


async def test_listing_is_public_and_newest_first_with_cursor(
    client: AsyncClient, db: Database
) -> None:
    trail = await trail_factory(db)
    author = await user_factory(db)
    rows = [await question_row(db, trail, author, minutes_ago=n) for n in (30, 20, 10)]
    await question_row(db, await trail_factory(db), author)  # other trail

    first = (await client.get(questions_url(trail["slug"]), params={"limit": 2})).json()
    assert [q["id"] for q in first["items"]] == [str(rows[2]["_id"]), str(rows[1]["_id"])]
    assert first["next_cursor"] is not None
    second = (
        await client.get(
            questions_url(trail["slug"]), params={"limit": 2, "cursor": first["next_cursor"]}
        )
    ).json()
    assert [q["id"] for q in second["items"]] == [str(rows[0]["_id"])]
    assert second["next_cursor"] is None

    bad = await client.get(questions_url(trail["slug"]), params={"cursor": "nu-e-cursor"})
    assert bad.status_code == 422


async def test_unknown_trail_is_404(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    await as_user(db, login_as)
    assert (await client.get(questions_url("nu-exista"))).status_code == 404
    response = await client.post(questions_url("nu-exista"), json={"text": "x" * 20})
    assert (response.status_code, code(response)) == (404, "not_found")


@pytest.mark.parametrize("text", ["scurt", " " * 20, "x" * 501])
async def test_question_text_must_be_10_to_500_characters(
    client: AsyncClient, db: Database, login_as: LoginAs, text: str
) -> None:
    await as_user(db, login_as)
    trail = await trail_factory(db)
    response = await client.post(questions_url(trail["slug"]), json={"text": text})
    assert (response.status_code, code(response)) == (422, "validation_error")
    assert await db[QUESTIONS].count_documents({}) == 0


async def test_question_text_limits_are_inclusive(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    trail = await trail_factory(db)
    await ask(client, trail["slug"], "x" * 10)
    await ask(client, trail["slug"], "x" * 500)


@pytest.mark.parametrize("text", ["", "   ", "x" * 1001])
async def test_answer_text_must_be_1_to_1000_characters(
    client: AsyncClient, db: Database, login_as: LoginAs, text: str
) -> None:
    await as_user(db, login_as)
    question = await question_row(db, await trail_factory(db), await user_factory(db))
    response = await answer(client, question["_id"], text)
    assert (response.status_code, code(response)) == (422, "validation_error")
    ok = await answer(client, question["_id"], "x")
    assert ok.status_code == 201
    assert (await answer(client, question["_id"], "x" * 1000)).status_code == 201


async def test_unknown_fields_are_rejected(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    trail = await trail_factory(db)
    response = await client.post(questions_url(trail["slug"]), json={"text": "x" * 20, "a": 1})
    assert response.status_code == 422


# --- authentication ----------------------------------------------------------------------------


async def test_writing_needs_login_and_a_verified_email(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    question = await question_row(db, trail, await user_factory(db))
    anonymous = await client.post(questions_url(trail["slug"]), json={"text": "x" * 20})
    assert anonymous.status_code == 401
    assert (await answer(client, question["_id"])).status_code == 401

    await login_as(await user_factory(db))  # email not verified
    asked = await client.post(questions_url(trail["slug"]), json={"text": "x" * 20})
    assert (asked.status_code, code(asked)) == (403, "email_not_verified")
    answered = await answer(client, question["_id"])
    assert (answered.status_code, code(answered)) == (403, "email_not_verified")
    assert await db[QUESTIONS].count_documents({}) == 1
    assert await db[ANSWERS].count_documents({}) == 0


# --- answers and badges ------------------------------------------------------------------------


async def test_answers_are_listed_oldest_first_with_the_right_badges(
    client: AsyncClient, db: Database
) -> None:
    trail = await trail_factory(db)
    area, other_area = await area_factory(db), await area_factory(db)
    hut, other_hut = (
        await poi_factory(db, category="alpine_hut"),
        await poi_factory(db, category="alpine_hut"),
    )
    await db[m.TRAIL_AREAS].insert_one({"trail_id": trail["_id"], "area_id": area["_id"]})
    await db[m.TRAIL_POIS].insert_one(
        {"trail_id": trail["_id"], "poi_id": hut["_id"], "distance_along_m": 10,
         "distance_from_trail_m": 5}
    )  # fmt: skip

    asker = await user_factory(db)
    question = await question_row(db, trail, asker)
    people = {
        name: await user_factory(db, display_name=name)
        for name in ("park", "keeper", "guide", "plain", "wrong_area", "wrong_hut", "both")
    }
    await grant(db, people["park"], "park_admin", "area", area["_id"])
    await grant(db, people["keeper"], "hut_keeper", "poi", hut["_id"])
    await grant(db, people["guide"], "guide")
    await grant(db, people["wrong_area"], "park_admin", "area", other_area["_id"])
    await grant(db, people["wrong_hut"], "hut_keeper", "poi", other_hut["_id"])
    await grant(db, people["both"], "guide")
    await grant(db, people["both"], "park_admin", "area", area["_id"])
    for minutes, name in enumerate(people):
        await answer_row(db, question, people[name], minutes_ago=100 - minutes, text=name)

    page = (await client.get(questions_url(trail["slug"]))).json()
    badges = {a["text"]: a["author_badge"] for a in page["items"][0]["answers"]}
    assert list(badges) == list(people)  # oldest first
    assert badges == {
        "park": "park_admin",
        "keeper": "hut_keeper",
        "guide": "guide",
        "plain": None,
        "wrong_area": None,
        "wrong_hut": None,
        "both": "park_admin",
    }
    first = page["items"][0]["answers"][0]
    assert set(first) == {"id", "author", "author_badge", "text", "created_at"}


async def test_answer_returns_the_badge_of_its_author(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    keeper = await as_user(db, login_as, display_name="Cabanier")
    await grant(db, keeper, "guide")
    question = await question_row(db, await trail_factory(db), await user_factory(db))
    response = await answer(client, question["_id"])
    assert response.status_code == 201
    body = response.json()
    assert body["author_badge"] == "guide"
    assert body["author"] == {"id": str(keeper["_id"]), "display_name": "Cabanier"}
    assert body["text"] == "Da, curge tot anul."


async def test_answering_unknown_hidden_or_retired_questions_fails(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    assert (await answer(client, uuid.uuid4())).status_code == 404
    trail = await trail_factory(db)
    hidden = await question_row(db, trail, await user_factory(db), status="hidden")
    assert (await answer(client, hidden["_id"])).status_code == 404
    retired = await trail_factory(db, status="retired", retired_at=datetime.now(UTC))
    old = await question_row(db, retired, await user_factory(db))
    response = await answer(client, old["_id"])
    assert (response.status_code, code(response)) == (410, "trail_retired")


# --- daily limits ------------------------------------------------------------------------------


async def test_at_most_five_questions_per_day(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    trail = await trail_factory(db)
    for _ in range(QUESTIONS_PER_DAY):
        await ask(client, trail["slug"])
    response = await client.post(questions_url(trail["slug"]), json={"text": "x" * 20})
    assert (response.status_code, code(response)) == (429, "rate_limited")
    assert response.headers["retry-after"]
    # Questions older than a day do not count.
    await db[QUESTIONS].update_many(
        {"user_id": user["_id"]},
        {"$set": {"created_at": datetime(2020, 1, 1, tzinfo=UTC)}},
    )
    await ask(client, trail["slug"])


async def test_at_most_twenty_answers_per_day(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    question = await question_row(db, await trail_factory(db), await user_factory(db))
    for _ in range(ANSWERS_PER_DAY):
        assert (await answer(client, question["_id"])).status_code == 201
    response = await answer(client, question["_id"])
    assert (response.status_code, code(response)) == (429, "rate_limited")
    assert await db[ANSWERS].count_documents({}) == ANSWERS_PER_DAY


async def test_limits_are_per_user(client: AsyncClient, db: Database, login_as: LoginAs) -> None:
    trail = await trail_factory(db)
    busy = await verified_user(db)
    for _ in range(QUESTIONS_PER_DAY):
        await question_row(db, trail, busy)
    await as_user(db, login_as)
    await ask(client, trail["slug"])


# --- e-mail to the author ----------------------------------------------------------------------


async def test_the_author_is_mailed_only_at_the_first_answer(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    trail = await trail_factory(db, name="Bușteni – Cabana Caraiman")
    asker = await verified_user(db, email="ana@exemplu.ro", display_name="Ana", locale="ro")
    question = await question_row(db, trail, asker)

    await as_user(db, login_as)
    assert (await answer(client, question["_id"])).status_code == 201
    assert len(outbox) == 1
    mail = outbox[0]
    assert mail.to == "ana@exemplu.ro"
    assert mail.subject == "Cineva a răspuns la întrebarea ta pe Montaro"
    assert "Bușteni – Cabana Caraiman" in mail.text
    assert f"/ro/trails/{trail['slug']}" in mail.html

    assert (await answer(client, question["_id"], "Încă un răspuns.")).status_code == 201
    await login_as(await verified_user(db))
    assert (await answer(client, question["_id"], "Al treilea.")).status_code == 201
    assert len(outbox) == 1


async def test_the_email_is_in_the_language_of_the_author(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    asker = await verified_user(db, email="ana@exemplu.ro", locale="en")
    question = await question_row(db, await trail_factory(db), asker)
    await as_user(db, login_as)
    await answer(client, question["_id"])
    assert outbox[0].subject == "Someone answered your question on Montaro"
    assert "/en/trails/" in outbox[0].html


async def test_answering_your_own_question_sends_no_email_and_keeps_the_first_one(
    client: AsyncClient, db: Database, login_as: LoginAs, outbox: list[OutgoingEmail]
) -> None:
    asker = await as_user(db, login_as, email="ana@exemplu.ro")
    question = await question_row(db, await trail_factory(db), asker)
    assert (await answer(client, question["_id"], "Am aflat: da.")).status_code == 201
    assert outbox == []
    await login_as(await verified_user(db))
    await answer(client, question["_id"])
    assert len(outbox) == 1


async def test_a_failed_email_does_not_lose_the_answer_and_is_retried(
    client: AsyncClient, db: Database, login_as: LoginAs, monkeypatch: pytest.MonkeyPatch
) -> None:
    from montaro_api.core import mail
    from montaro_api.core.errors import AppError

    class Broken:
        async def send(self, message: OutgoingEmail) -> None:
            raise AppError("provider_unavailable", 502, "The e-mail could not be sent.")

    sent: list[OutgoingEmail] = []

    class Working:
        async def send(self, message: OutgoingEmail) -> None:
            sent.append(message)

    asker = await verified_user(db, email="ana@exemplu.ro")
    question = await question_row(db, await trail_factory(db), asker)
    await as_user(db, login_as)
    previous = mail.set_transport(Broken())
    try:
        assert (await answer(client, question["_id"])).status_code == 201
        assert await db[ANSWERS].count_documents({}) == 1
        mail.set_transport(Working())
        assert (await answer(client, question["_id"], "A doua încercare.")).status_code == 201
    finally:
        mail.set_transport(previous)
    assert len(sent) == 1


# --- hidden entries ----------------------------------------------------------------------------


async def test_hidden_entries_are_listed_only_to_their_author(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    trail = await trail_factory(db)
    author = await verified_user(db)
    other = await verified_user(db)
    hidden_q = await question_row(db, trail, author, status="hidden", minutes_ago=5)
    shown_q = await question_row(db, trail, other, minutes_ago=3)
    await answer_row(db, shown_q, author, status="hidden", text="ascuns", minutes_ago=2)
    await answer_row(db, shown_q, other, text="vizibil", minutes_ago=1)

    def ids(page: Any) -> list[str]:
        return [q["id"] for q in page["items"]]

    anonymous = (await client.get(questions_url(trail["slug"]))).json()
    assert ids(anonymous) == [str(shown_q["_id"])]
    assert [a["text"] for a in anonymous["items"][0]["answers"]] == ["vizibil"]

    await login_as(author)
    mine = (await client.get(questions_url(trail["slug"]))).json()
    assert ids(mine) == [str(shown_q["_id"]), str(hidden_q["_id"])]
    assert [a["text"] for a in mine["items"][0]["answers"]] == ["ascuns", "vizibil"]


# --- deleting ----------------------------------------------------------------------------------


async def test_a_user_deletes_their_own_question_with_its_answers(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    question = await question_row(db, await trail_factory(db), user)
    await answer_row(db, question, await user_factory(db))
    response = await client.delete(f"/api/v1/questions/{question['_id']}")
    assert response.status_code == 204
    assert await db[QUESTIONS].count_documents({}) == 0
    assert await db[ANSWERS].count_documents({}) == 0
    again = await client.delete(f"/api/v1/questions/{question['_id']}")
    assert (again.status_code, code(again)) == (404, "not_found")


async def test_a_user_deletes_their_own_answer_only(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    question = await question_row(db, await trail_factory(db), await user_factory(db))
    mine = await answer_row(db, question, user)
    theirs = await answer_row(db, question, await user_factory(db))
    forbidden = await client.delete(f"/api/v1/answers/{theirs['_id']}")
    assert (forbidden.status_code, code(forbidden)) == (403, "forbidden")
    assert (await client.delete(f"/api/v1/answers/{mine['_id']}")).status_code == 204
    assert await db[ANSWERS].count_documents({}) == 1
    assert (await client.delete(f"/api/v1/answers/{uuid.uuid4()}")).status_code == 404


async def test_nobody_deletes_the_question_of_somebody_else(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    await as_user(db, login_as)
    question = await question_row(db, await trail_factory(db), await user_factory(db))
    response = await client.delete(f"/api/v1/questions/{question['_id']}")
    assert (response.status_code, code(response)) == (403, "forbidden")
    assert await db[QUESTIONS].count_documents({}) == 1


async def test_deleting_works_on_retired_trails(
    client: AsyncClient, db: Database, login_as: LoginAs
) -> None:
    user = await as_user(db, login_as)
    trail = await trail_factory(db, status="retired", retired_at=datetime.now(UTC))
    question = await question_row(db, trail, user)
    assert (await client.delete(f"/api/v1/questions/{question['_id']}")).status_code == 204


# --- export and account deletion ---------------------------------------------------------------


async def test_export_and_delete_cover_the_questions_and_answers_of_the_user(
    db: Database,
) -> None:
    trail = await trail_factory(db)
    user, other = await user_factory(db), await user_factory(db)
    mine = await question_row(db, trail, user)
    theirs = await question_row(db, trail, other)
    await answer_row(db, theirs, user, text="al meu")
    await answer_row(db, mine, other, text="al lor, la întrebarea mea")
    await answer_row(db, theirs, other, text="al lor")

    exported = await export_user_data(db, user["_id"])
    assert [q["id"] for q in exported["questions"]] == [str(mine["_id"])]
    assert exported["questions"][0]["trail_slug"] == trail["slug"]
    assert [a["text"] for a in exported["answers"]] == ["al meu"]
    assert exported["answers"][0]["question_id"] == str(theirs["_id"])

    await delete_user_data(db, user["_id"])
    assert [q["_id"] async for q in db[QUESTIONS].find({})] == [theirs["_id"]]
    assert [a["text"] async for a in db[ANSWERS].find({})] == ["al lor"]
    await delete_user_data(db, user["_id"])  # idempotent

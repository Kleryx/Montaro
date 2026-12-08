"""/api/v1/me/guide-profile and /api/v1/guides (issue #188): only guides create a profile, the
list shows only public profiles of guides with an active role, and the area filter works."""

import uuid
from collections.abc import Awaitable, Callable
from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.security import CurrentUser, NullSessionBackend
from montaro_api.modules.guides import delete, export
from montaro_api.modules.guides.schema import GUIDE_PROFILES
from montaro_api.modules.guides.schemas import GuideProfileIn
from pydantic import ValidationError
from tests.factories import area_factory, user_factory

ME = "/api/v1/me/guide-profile"
GUIDES = "/api/v1/guides"
LoginAs = Callable[..., Awaitable[CurrentUser]]


def body(**overrides: Any) -> dict[str, Any]:
    return {
        "display_name": "Mihai Ghidul",
        "bio": "Ghid în Bucegi și Piatra Craiului din 2012.",
        "languages": ["ro", "en"],
        "area_ids": [],
        "certifications_text": "Ghid montan atestat, nr. 123/2012",
        "contact_url": "https://ghid.exemplu.ro/contact",
        "public": True,
        **overrides,
    }


# --- models (no database) ------------------------------------------------------------------------


def test_profile_is_private_unless_published() -> None:
    profile = GuideProfileIn.model_validate({k: v for k, v in body().items() if k != "public"})
    assert profile.public is False


def test_blank_optional_texts_become_null_and_names_are_trimmed() -> None:
    profile = GuideProfileIn.model_validate(body(bio="   ", contact_url="", display_name=" Ana "))
    assert profile.bio is None and profile.contact_url is None
    assert profile.display_name == "Ana"


@pytest.mark.parametrize(
    "overrides",
    [
        {"display_name": "A"},
        {"bio": "x" * 2001},
        {"certifications_text": ""},
        {"certifications_text": "x" * 501},
        {"languages": []},
        {"languages": ["ro", "ro"]},
        {"languages": ["klingon"]},
        {"area_ids": ["nu-e-uuid"]},
        {"contact_url": "javascript:alert(1)"},
        {"contact_url": "ftp://ghid.exemplu.ro"},
        {"contact_url": "https://"},
        {"contact_url": "https://" + "x" * 300},
        {"rating": 5},
    ],
)
def test_invalid_bodies_are_rejected(overrides: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        GuideProfileIn.model_validate(body(**overrides))


def test_limits_are_accepted() -> None:
    profile = GuideProfileIn.model_validate(
        body(bio="x" * 2000, certifications_text="y" * 500, languages=list(m.USER_LOCALES))
    )
    assert profile.bio is not None and len(profile.bio) == 2000


def test_duplicate_areas_are_rejected() -> None:
    area = str(uuid.uuid4())
    with pytest.raises(ValidationError):
        GuideProfileIn.model_validate(body(area_ids=[area, area]))


# --- API (database) ------------------------------------------------------------------------------


async def guide(
    db: Database,
    client: AsyncClient,
    login_as: LoginAs,
    roles: list[Any] | None = None,
    **overrides: Any,
) -> Document:
    """A guide who has saved a profile, then logs out."""
    user = await user_factory(db)
    await login_as(user, roles=["guide"] if roles is None else roles)
    response = await client.put(ME, json=body(**overrides))
    assert response.status_code == 200, response.text
    return user


def anonymous(app: FastAPI) -> None:
    app.state.session_backend = NullSessionBackend()


def names(response: Any) -> list[str]:
    return [g["display_name"] for g in response.json()["items"]]


async def test_only_guides_create_a_profile(
    db: Database, client: AsyncClient, login_as: LoginAs, app: FastAPI
) -> None:
    anonymous(app)
    assert (await client.put(ME, json=body())).status_code == 401
    await login_as(await user_factory(db))
    response = await client.put(ME, json=body())
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"
    # A guide role on one area only is not a guide.
    area = await area_factory(db)
    await login_as(await user_factory(db), roles=[("guide", "area", area["_id"])])
    assert (await client.put(ME, json=body())).status_code == 403
    assert await db[GUIDE_PROFILES].count_documents({}) == 0


async def test_guide_creates_and_replaces_the_profile(
    db: Database, client: AsyncClient, login_as: LoginAs
) -> None:
    bucegi = await area_factory(db, name="Bucegi", kind="massif")
    user = await user_factory(db)
    await login_as(user, roles=["guide"])
    created = await client.put(ME, json=body(area_ids=[str(bucegi["_id"])], public=False))
    assert created.status_code == 200, created.text
    data = created.json()
    assert data["user_id"] == str(user["_id"])
    assert data["areas"] == [{"id": str(bucegi["_id"]), "name": "Bucegi"}]
    assert data["public"] is False
    replaced = await client.put(ME, json=body(display_name="Mihai P.", bio=None, area_ids=[]))
    assert replaced.json()["display_name"] == "Mihai P."
    assert replaced.json()["bio"] is None and replaced.json()["areas"] == []
    assert await db[GUIDE_PROFILES].count_documents({"_id": user["_id"]}) == 1


async def test_unknown_area_is_rejected(
    db: Database, client: AsyncClient, login_as: LoginAs
) -> None:
    await login_as(await user_factory(db), roles=["guide"])
    response = await client.put(ME, json=body(area_ids=[str(uuid.uuid4())]))
    assert response.status_code == 422
    assert response.json()["error"]["details"]["fields"][0]["field"] == "area_ids"


async def test_list_shows_only_public_profiles_of_active_guides(
    db: Database, client: AsyncClient, login_as: LoginAs, app: FastAPI
) -> None:
    await guide(db, client, login_as, display_name="Zoe Publică")
    await guide(db, client, login_as, display_name="Ana Publică")
    await guide(db, client, login_as, display_name="Privatul", public=False)
    revoked = await guide(db, client, login_as, display_name="Fără rol")
    await db[m.USER_ROLES].delete_many({"user_id": revoked["_id"]})
    banned = await guide(db, client, login_as, display_name="Suspendat")
    await db[m.USERS].update_one(
        {"_id": banned["_id"]}, {"$set": {"banned_until": m.now() + timedelta(days=3)}}
    )
    gone = await guide(db, client, login_as, display_name="Șters")
    await db[m.USERS].update_one({"_id": gone["_id"]}, {"$set": {"deleted_at": m.now()}})
    served = await guide(db, client, login_as, display_name="Bianca Revenită")
    await db[m.USERS].update_one(
        {"_id": served["_id"]}, {"$set": {"banned_until": m.now() - timedelta(days=1)}}
    )

    anonymous(app)
    response = await client.get(GUIDES)
    assert response.status_code == 200
    assert names(response) == ["Ana Publică", "Bianca Revenită", "Zoe Publică"]
    for user in (revoked, banned, gone):
        assert (await client.get(f"{GUIDES}/{user['_id']}")).status_code == 404


async def test_private_profile_is_not_found(
    db: Database, client: AsyncClient, login_as: LoginAs, app: FastAPI
) -> None:
    user = await guide(db, client, login_as, public=False)
    anonymous(app)
    assert (await client.get(f"{GUIDES}/{user['_id']}")).status_code == 404
    assert (await client.get(f"{GUIDES}/{uuid.uuid4()}")).status_code == 404


async def test_area_filter(
    db: Database, client: AsyncClient, login_as: LoginAs, app: FastAPI
) -> None:
    bucegi = await area_factory(db, name="Bucegi", kind="massif")
    fagaras = await area_factory(db, name="Făgăraș", kind="massif")
    await guide(db, client, login_as, display_name="Doar Bucegi", area_ids=[str(bucegi["_id"])])
    await guide(
        db,
        client,
        login_as,
        display_name="Amândouă",
        area_ids=[str(fagaras["_id"]), str(bucegi["_id"])],
    )
    await guide(db, client, login_as, display_name="Doar Făgăraș", area_ids=[str(fagaras["_id"])])
    anonymous(app)
    assert names(await client.get(GUIDES, params={"area_id": str(bucegi["_id"])})) == [
        "Amândouă",
        "Doar Bucegi",
    ]
    listed = (await client.get(GUIDES, params={"area_id": str(fagaras["_id"])})).json()["items"]
    assert [g["display_name"] for g in listed] == ["Amândouă", "Doar Făgăraș"]
    # Areas come sorted by name.
    assert [a["name"] for a in listed[0]["areas"]] == ["Bucegi", "Făgăraș"]
    empty = await client.get(GUIDES, params={"area_id": str(uuid.uuid4())})
    assert empty.json() == {"items": [], "next_cursor": None}
    assert (await client.get(GUIDES, params={"area_id": "bucegi"})).status_code == 422


async def test_list_pages_by_name(
    db: Database, client: AsyncClient, login_as: LoginAs, app: FastAPI
) -> None:
    for name in ("Cezar", "Ana", "Bogdan"):
        await guide(db, client, login_as, display_name=name)
    anonymous(app)
    first = (await client.get(GUIDES, params={"limit": 2})).json()
    assert [g["display_name"] for g in first["items"]] == ["Ana", "Bogdan"]
    second = (await client.get(GUIDES, params={"limit": 2, "cursor": first["next_cursor"]})).json()
    assert [g["display_name"] for g in second["items"]] == ["Cezar"]
    assert second["next_cursor"] is None


async def test_public_profile_details(
    db: Database, client: AsyncClient, login_as: LoginAs, app: FastAPI
) -> None:
    bucegi = await area_factory(db, name="Bucegi", kind="massif")
    user = await guide(db, client, login_as, area_ids=[str(bucegi["_id"])])
    anonymous(app)
    data = (await client.get(f"{GUIDES}/{user['_id']}")).json()
    assert data["display_name"] == "Mihai Ghidul"
    assert data["languages"] == ["ro", "en"]
    assert data["certifications_text"] == "Ghid montan atestat, nr. 123/2012"
    assert data["contact_url"] == "https://ghid.exemplu.ro/contact"
    assert data["areas"] == [{"id": str(bucegi["_id"]), "name": "Bucegi"}]


async def test_export_and_delete(db: Database, client: AsyncClient, login_as: LoginAs) -> None:
    user = await guide(db, client, login_as)
    exported = await export.export_user_data(db, user["_id"])
    assert exported["guide_profile"]["display_name"] == "Mihai Ghidul"
    await delete.delete_user_data(db, user["_id"])
    assert await db[GUIDE_PROFILES].count_documents({"_id": user["_id"]}) == 0
    assert await export.export_user_data(db, user["_id"]) == {"guide_profile": None}

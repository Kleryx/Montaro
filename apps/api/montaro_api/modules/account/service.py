"""Profile, e-mail change, password change and sessions. Nothing here logs addresses, passwords
or tokens."""

import uuid
from datetime import timedelta
from typing import Any

from pymongo.errors import DuplicateKeyError

from montaro_api.core import models as m
from montaro_api.core.db import Database, Document
from montaro_api.core.errors import AppError
from montaro_api.core.mail import render_email, send_email
from montaro_api.modules.auth import crypto
from montaro_api.modules.auth.schema import EMAIL_TOKENS, SESSIONS
from montaro_api.modules.auth.service import issue_token as issue_auth_token
from montaro_api.modules.auth.service import (
    revoke_all_sessions,
    weak_password,
)

CHANGE_EMAIL_TTL = timedelta(hours=24)
USER_AGENT_SHOWN = 120

SUBJECTS = {
    "change_email": {
        "ro": "Confirmă noua adresă de e-mail",
        "en": "Confirm your new e-mail address",
    },
    "email_in_use": {
        "ro": "Există deja un cont Muntaro cu această adresă",
        "en": "A Muntaro account with this address already exists",
    },
    "email_changed": {
        "ro": "Adresa contului a fost schimbată",
        "en": "Your account address was changed",
    },
    "password_changed": {"ro": "Parola ta a fost schimbată", "en": "Your password was changed"},
}


async def send_template(to: str, name: str, locale: str, context: dict[str, Any]) -> None:
    html, text = render_email("account", name, locale, context)
    await send_email(to, SUBJECTS[name][locale], html, text)


def invalid_credentials() -> AppError:
    return AppError("invalid_credentials", 401, "Invalid password.")


def invalid_token() -> AppError:
    return AppError("invalid_token", 400, "The link is not valid.")


async def load_user(db: Database, user_id: uuid.UUID) -> Document:
    user = await db[m.USERS].find_one({"_id": user_id})
    if user is None:
        raise AppError("unauthorized", 401, "Authentication required.")
    return user


# --- profile ---------------------------------------------------------------------------------


async def update_profile(
    db: Database, user_id: uuid.UUID, display_name: str | None, locale: str | None
) -> Document:
    changes: dict[str, Any] = {}
    if display_name is not None:
        changes["display_name"] = display_name
    if locale is not None:
        changes["locale"] = locale
    if changes:
        await db[m.USERS].update_one({"_id": user_id}, {"$set": m.touch(changes)})
    return await load_user(db, user_id)


async def set_avatar(db: Database, user_id: uuid.UUID, avatar: str | None) -> Document:
    """Stores the chosen avatar id; `None` removes the field (back to no avatar)."""
    if avatar is None:
        update: dict[str, Any] = {"$unset": {"avatar": ""}, "$set": m.touch({})}
    else:
        update = {"$set": m.touch({"avatar": avatar})}
    await db[m.USERS].update_one({"_id": user_id}, update)
    return await load_user(db, user_id)


# --- e-mail change ---------------------------------------------------------------------------


async def request_email_change(
    db: Database,
    web_url: str,
    user_id: uuid.UUID,
    new_email: str,
    password: str | None,
    confirm_email: str | None,
) -> None:
    """Checks who asks, then sends the confirmation link to the new address.

    The caller answers 202 whether or not the new address already has an account: in that case
    the owner of the address gets an explanation instead of a link, and nothing is stored.
    """
    user = await load_user(db, user_id)
    if user.get("password_hash"):
        if password is None or not crypto.verify_password(user["password_hash"], password):
            raise invalid_credentials()
    elif confirm_email is None or confirm_email.strip().lower() != user["email_lower"]:
        raise AppError(
            "confirm_email_mismatch",
            422,
            "Type your current e-mail address to confirm the change.",
        )
    new_email = new_email.strip()
    existing = await db[m.USERS].find_one({"email_lower": new_email.lower()})
    if existing is not None:
        await send_template(
            existing["email"], "email_in_use", existing["locale"], {"web_url": web_url}
        )
        return
    token = await issue_auth_token(db, user_id, "change_email", CHANGE_EMAIL_TTL)
    await db[EMAIL_TOKENS].update_one(
        {"token_hash": crypto.token_hash(token)}, {"$set": {"new_email": new_email}}
    )
    link = f"{web_url.rstrip('/')}/confirm-email-change?token={token}"
    await send_template(new_email, "change_email", user["locale"], {"link": link, "hours": 24})


async def confirm_email_change(db: Database, user_id: uuid.UUID, token: str) -> Document:
    """Switches the account to the address the token was sent to, then tells the old address.

    The token must belong to the signed-in user. The new address counts as verified, because the
    token proves access to it.
    """
    now = m.now()
    row = await db[EMAIL_TOKENS].find_one(
        {"token_hash": crypto.token_hash(token), "purpose": "change_email"}
    )
    if row is None or row["used_at"] is not None or row["user_id"] != user_id:
        raise invalid_token()
    if row["expires_at"] <= now:
        raise AppError("token_expired", 410, "The link has expired.")
    new_email = row.get("new_email")
    if not new_email:
        raise invalid_token()
    user = await load_user(db, user_id)
    claimed = await db[EMAIL_TOKENS].update_one(
        {"_id": row["_id"], "used_at": None}, {"$set": {"used_at": now}}
    )
    if claimed.modified_count != 1:
        raise invalid_token()
    old_email = user["email"]
    try:
        await db[m.USERS].update_one(
            {"_id": user_id},
            {
                "$set": m.touch(
                    {
                        "email": new_email,
                        "email_lower": new_email.lower(),
                        "email_verified_at": now,
                    }
                )
            },
        )
    except DuplicateKeyError as exc:
        # Someone registered the address after the link was sent.
        raise AppError("email_taken", 409, "This address is already used by an account.") from exc
    await send_template(old_email, "email_changed", user["locale"], {"new_email": new_email})
    return await load_user(db, user_id)


# --- password --------------------------------------------------------------------------------


async def current_session_id(db: Database, token: str | None) -> uuid.UUID | None:
    if token is None:
        return None
    session = await db[SESSIONS].find_one(
        {"token_hash": crypto.token_hash(token), "revoked_at": None}, projection={"_id": 1}
    )
    return None if session is None else session["_id"]


async def change_password(
    db: Database,
    user_id: uuid.UUID,
    current_session: uuid.UUID | None,
    current_password: str,
    new_password: str,
) -> None:
    """Sets the new password, revokes every other session and tells the owner.

    An account without a password cannot give a current one, so it gets `401 invalid_credentials`.
    """
    user = await load_user(db, user_id)
    if not crypto.verify_password(user.get("password_hash"), current_password):
        raise invalid_credentials()
    if crypto.is_weak_password(new_password):
        raise weak_password()
    await db[m.USERS].update_one(
        {"_id": user_id}, {"$set": m.touch({"password_hash": crypto.hash_password(new_password)})}
    )
    if current_session is None:
        await revoke_all_sessions(db, user_id)
    else:
        await db[SESSIONS].update_many(
            {"user_id": user_id, "revoked_at": None, "_id": {"$ne": current_session}},
            {"$set": {"revoked_at": m.now()}},
        )
    await send_template(user["email"], "password_changed", user["locale"], {})


# --- sessions --------------------------------------------------------------------------------


async def list_sessions(
    db: Database, user_id: uuid.UUID, current_session: uuid.UUID | None
) -> list[dict[str, Any]]:
    rows = (
        await db[SESSIONS]
        .find({"user_id": user_id, "revoked_at": None, "expires_at": {"$gt": m.now()}})
        .sort([("last_seen_at", -1), ("_id", 1)])
        .to_list(None)
    )
    return [
        {
            "id": str(row["_id"]),
            "created_at": row["created_at"],
            "last_seen_at": row["last_seen_at"],
            "user_agent": (row.get("user_agent") or None) and row["user_agent"][:USER_AGENT_SHOWN],
            "current": row["_id"] == current_session,
        }
        for row in rows
    ]


async def revoke_other_session(
    db: Database, user_id: uuid.UUID, current_session: uuid.UUID | None, session_id: str
) -> None:
    """Revokes one of the user's own sessions. The current one is refused: that is logout."""
    not_found = AppError("not_found", 404, "Session not found.")
    try:
        target = uuid.UUID(session_id)
    except ValueError:
        raise not_found from None
    row = await db[SESSIONS].find_one({"_id": target, "user_id": user_id, "revoked_at": None})
    if row is None:
        raise not_found
    if target == current_session:
        raise AppError("cannot_revoke_current", 422, "Use logout to end the current session.")
    await db[SESSIONS].update_one(
        {"_id": target, "revoked_at": None}, {"$set": {"revoked_at": m.now()}}
    )


# --- map preferences --------------------------------------------------------------------------


async def map_preferences(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """The saved map settings; empty when the user never changed them."""
    document = await db[m.USERS].find_one({"_id": user_id}, {"map_preferences": 1})
    saved = (document or {}).get("map_preferences") or {}
    return {
        "basemap": saved.get("basemap"),
        "layers": saved.get("layers") or {},
        "hidden": saved.get("hidden"),
    }


async def save_map_preferences(
    db: Database,
    user_id: uuid.UUID,
    basemap: str | None,
    layers: dict[str, bool],
    hidden: dict[str, list[str]] | None = None,
) -> dict[str, Any]:
    """Saves the settings; without `hidden` the saved legend choices stay as they were."""
    document = await db[m.USERS].find_one({"_id": user_id}, {"map_preferences": 1})
    previous = (document or {}).get("map_preferences") or {}
    if hidden is None:
        hidden = previous.get("hidden")
    value: dict[str, Any] = {"basemap": basemap, "layers": layers, "hidden": hidden}
    # The weather band choice shares this object; saving the map settings must not drop it.
    if previous.get("weather_open") is not None:
        value["weather_open"] = previous["weather_open"]
    await db[m.USERS].update_one({"_id": user_id}, {"$set": m.touch({"map_preferences": value})})
    return {"basemap": basemap, "layers": layers, "hidden": hidden}


async def weather_preferences(db: Database, user_id: uuid.UUID) -> dict[str, Any]:
    """Whether the weather band of `/explore` was left open; `None` when never chosen."""
    document = await db[m.USERS].find_one({"_id": user_id}, {"map_preferences": 1})
    saved = (document or {}).get("map_preferences") or {}
    return {"open": saved.get("weather_open")}


async def save_weather_preferences(
    db: Database, user_id: uuid.UUID, open_: bool
) -> dict[str, Any]:
    document = await db[m.USERS].find_one({"_id": user_id}, {"map_preferences": 1})
    saved = dict((document or {}).get("map_preferences") or {})
    saved.setdefault("basemap", None)
    saved.setdefault("layers", {})
    saved["weather_open"] = open_
    await db[m.USERS].update_one({"_id": user_id}, {"$set": m.touch({"map_preferences": saved})})
    return {"open": open_}

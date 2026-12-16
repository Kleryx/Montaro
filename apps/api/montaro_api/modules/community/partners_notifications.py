"""Notifications of the tour partners and of "Thank you, hiker" (#1340).

They go through the same filter as every community notification (`community_notifications._send`:
not to the actor, not between blocked people, not for muted people) and under the person's
`community_replies` preference. The text of a note, a message or the meeting place is never part
of a notification: it could be read on a locked screen or in an e-mail.
"""

import uuid
from typing import Any

from montaro_api.core.background import in_background
from montaro_api.core.db import Database
from montaro_api.modules.community.notifications import _name, _send, _who


@in_background
async def notify_join_request(
    db: Database, actor_id: uuid.UUID, tour: dict[str, Any]
) -> None:
    ro, en = _who(await _name(db, actor_id), "Cineva", "Someone")
    await _send(
        db, tour["author_id"], actor_id, "community_tour_request",
        {"ro": "Cerere de alăturare la tură", "en": "Request to join your tour"},
        {"ro": f"{ro} vrea să vină cu tine la tură.", "en": f"{en} wants to join your tour."},
        f"/community?tab=tours&tour={tour['_id']}",
    )  # fmt: skip


@in_background
async def notify_decision(
    db: Database, actor_id: uuid.UUID, recipient_id: uuid.UUID, tour: dict[str, Any], accepted: bool
) -> None:
    ro, en = _who(await _name(db, actor_id), "Autorul", "The author")
    if accepted:
        body = {
            "ro": f"{ro} te-a acceptat la tură. Locul de întâlnire e acum vizibil.",
            "en": f"{en} accepted you for the tour. The meeting place is now visible.",
        }
        title = {"ro": "Ai fost acceptat la tură", "en": "You were accepted for the tour"}
    else:
        body = {
            "ro": f"{ro} nu te poate include la această tură.",
            "en": f"{en} cannot include you in this tour.",
        }
        title = {"ro": "Răspuns la cererea ta", "en": "Answer to your request"}
    await _send(
        db, recipient_id, actor_id, "community_tour_decision", title, body,
        f"/community?tab=tours&tour={tour['_id']}",
    )  # fmt: skip


@in_background
async def notify_cancelled(
    db: Database, actor_id: uuid.UUID, recipient_id: uuid.UUID, tour: dict[str, Any]
) -> None:
    ro, en = _who(await _name(db, actor_id), "Autorul", "The author")
    await _send(
        db, recipient_id, actor_id, "community_tour_cancelled",
        {"ro": "Tură anulată", "en": "Tour cancelled"},
        {"ro": f"{ro} a anulat tura.", "en": f"{en} cancelled the tour."},
        f"/community?tab=tours&tour={tour['_id']}",
    )  # fmt: skip


@in_background
async def notify_thanks(db: Database, actor_id: uuid.UUID, recipient_id: uuid.UUID) -> None:
    """The reporter learns that somebody found the report useful. No name is shown: the
    appreciation counts, not who gave it."""
    await _send(
        db, recipient_id, actor_id, "community_thanks",
        {"ro": "Mulțumesc, drumeț!", "en": "Thank you, hiker!"},
        {
            "ro": "Cineva a găsit util raportul tău de pe traseu.",
            "en": "Someone found your trail report useful.",
        },
        "/community",
    )  # fmt: skip

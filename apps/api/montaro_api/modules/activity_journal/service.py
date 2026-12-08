"""The journal PDF of an activity: only its owner may download it, others get `404`."""

import re
import uuid

from starlette.concurrency import run_in_threadpool

from montaro_api.core.db import Database
from montaro_api.core.errors import AppError
from montaro_api.modules.activities.schema import ACTIVITIES
from montaro_api.modules.activities.service import to_activity
from montaro_api.modules.activity_journal.render import journal_html
from montaro_api.modules.activity_journal.texts import texts_for


def _pdf(html: str) -> bytes:
    try:
        from weasyprint import HTML  # native libraries (Pango) are needed at import time
    except (ImportError, OSError) as exc:
        raise AppError(
            "pdf_not_available", 503, "PDF generation is not available on this server."
        ) from exc
    return HTML(string=html).write_pdf()


def filename(name: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9]+", "-", name).strip("-").lower()[:60]
    return f"montaro-{slug or 'activitate'}.pdf"


async def journal_pdf(
    db: Database, user_id: uuid.UUID, activity_id: uuid.UUID, locale: str
) -> tuple[bytes, str]:
    doc = await db[ACTIVITIES].find_one({"_id": activity_id, "user_id": user_id})
    if doc is None:
        raise AppError("not_found", 404, "Activity not found.")
    activity = await to_activity(db, doc, owner=True, locale=locale)
    html = journal_html(activity, locale, texts_for(locale))
    return await run_in_threadpool(_pdf, html), filename(activity.name)

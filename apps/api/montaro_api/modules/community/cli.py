"""Reading the reports of chat messages (issue #1339), for the moderators, without a browser.

    python -m montaro_api.cli community list-message-reports --limit 20

A report keeps a copy of the reported text. Nothing is deleted or hidden by this command.
"""

import asyncio
import json
from typing import Annotated

import typer

from montaro_api.core.config import get_settings
from montaro_api.core.db import database_of, make_client
from montaro_api.modules.community.messages_schema import MESSAGE_REPORTS

app = typer.Typer(help="Community: reports of chat messages.", no_args_is_help=True)


@app.callback()
def community() -> None:
    """Community: reports of chat messages."""


async def _reports(limit: int) -> list[dict[str, object]]:
    client = make_client(get_settings().mongodb_url)
    try:
        db = database_of(client)
        rows = await db[MESSAGE_REPORTS].find().sort("created_at", -1).limit(limit).to_list(None)
        return [
            {
                "id": str(r["_id"]),
                "message_id": str(r["message_id"]),
                "conversation_id": str(r["conversation_id"]),
                "reporter_id": str(r["reporter_id"]),
                "author_id": str(r["author_id"]),
                "reason": r["reason"],
                "note": r.get("text"),
                "text": r["text_copy"],
                "attachment": {"kind": r["attachment"]["kind"], "id": str(r["attachment"]["id"])}
                if r.get("attachment")
                else None,
                "created_at": r["created_at"].isoformat(),
            }
            for r in rows
        ]
    finally:
        await client.close()


@app.command("list-message-reports")
def list_message_reports(
    limit: Annotated[int, typer.Option(min=1, max=200)] = 20,
) -> None:
    """The newest reports of chat messages, as JSON."""
    typer.echo(json.dumps(asyncio.run(_reports(limit)), ensure_ascii=False, indent=2))

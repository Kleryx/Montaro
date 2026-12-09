"""Reading the team's testing notes without a browser.

    python -m montaro_api.cli feedback list --status nou --format markdown
    python -m montaro_api.cli feedback mark <id> --status preluat --issue <url>
"""

import asyncio
import json
import uuid
from enum import StrEnum
from typing import Annotated

import typer

from montaro_api.core.config import get_settings
from montaro_api.core.db import database_of, make_client
from montaro_api.core.errors import AppError
from montaro_api.core.pagination import MAX_LIMIT, PageParams, decode_cursor
from montaro_api.modules.feedback_notes import service
from montaro_api.modules.feedback_notes.schemas import FeedbackNoteOut, FeedbackNoteUpdate

app = typer.Typer(help="Team testing notes (bugs and ideas).", no_args_is_help=True)

TYPE_LABELS = {"bug": "Bug", "idea": "Idee", "other": "Altceva"}


class Status(StrEnum):
    nou = "nou"
    preluat = "preluat"
    rezolvat = "rezolvat"
    respins = "respins"


class Format(StrEnum):
    markdown = "markdown"
    json = "json"


@app.callback()
def feedback() -> None:
    """Team testing notes (bugs and ideas)."""


def as_markdown(notes: list[FeedbackNoteOut]) -> str:
    if not notes:
        return "Nicio notă."
    blocks = []
    for n in notes:
        ctx = n.context
        lines = [
            f"## {TYPE_LABELS.get(n.type, n.type)} · {n.id}",
            f"- Data: {n.created_at.strftime('%Y-%m-%d %H:%M')} UTC",
            f"- Autor: {n.author.display_name or n.author.id}",
            f"- Status: {n.status}" + (f" ({n.issue_url})" if n.issue_url else ""),
            f"- Pagina: {n.url}" + (f" — „{n.page_title}”" if n.page_title else ""),
            f"- Context: limba {ctx.locale or '?'}, tema {ctx.theme or '?'}, "
            f"ecran {ctx.viewport or '?'}",
            "",
            n.text,
        ]
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks)


async def _all(status: str | None, limit: int) -> list[FeedbackNoteOut]:
    client = make_client(get_settings().mongodb_url)
    try:
        db = database_of(client)
        notes: list[FeedbackNoteOut] = []
        cursor = None
        while len(notes) < limit:
            page = await service.list_notes(
                db,
                status,
                PageParams(limit=min(MAX_LIMIT, limit - len(notes)),
                           cursor=decode_cursor(cursor) if cursor else None),
            )
            notes.extend(page.items)
            cursor = page.next_cursor
            if cursor is None:
                break
        return notes
    finally:
        await client.close()


async def _mark(note_id: uuid.UUID, update: FeedbackNoteUpdate) -> FeedbackNoteOut:
    client = make_client(get_settings().mongodb_url)
    try:
        return await service.update_note(database_of(client), note_id, update)
    finally:
        await client.close()


@app.command("list")
def list_cmd(
    status: Annotated[Status | None, typer.Option(help="Only notes with this status.")] = None,
    fmt: Annotated[Format, typer.Option("--format", help="markdown or json.")] = Format.markdown,
    limit: Annotated[int, typer.Option(min=1, help="At most this many notes.")] = 500,
) -> None:
    """Notes, newest first."""
    notes = asyncio.run(_all(status.value if status else None, limit))
    if fmt is Format.json:
        typer.echo(json.dumps([n.model_dump(mode="json") for n in notes], ensure_ascii=False, indent=2))
    else:
        typer.echo(as_markdown(notes))


@app.command("mark")
def mark_cmd(
    note_id: Annotated[str, typer.Argument(help="Id of the note.")],
    status: Annotated[Status, typer.Option(help="New status.")],
    issue: Annotated[str | None, typer.Option(help="Link to the issue made from the note.")] = None,
) -> None:
    """Changes the status of a note (and the link to its issue)."""
    try:
        fields: dict[str, object] = {"status": status.value}
        if issue is not None:
            fields["issue_url"] = issue
        note = asyncio.run(_mark(uuid.UUID(note_id), FeedbackNoteUpdate(**fields)))  # type: ignore[arg-type]
    except (ValueError, AppError) as exc:
        message = exc.message if isinstance(exc, AppError) else str(exc)
        typer.echo(f"Error: {message}", err=True)
        raise typer.Exit(1) from exc
    typer.echo(f"Nota {note.id}: {note.status}" + (f" ({note.issue_url})" if note.issue_url else ""))

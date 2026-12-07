"""`python -m montaro_api.cli roles grant-role --email <e> --role admin`."""

import asyncio
import uuid
from typing import Annotated

import typer

from montaro_api.core.config import get_settings
from montaro_api.core.db import Database, database_of, make_client
from montaro_api.core.errors import AppError
from montaro_api.modules.roles import service
from montaro_api.modules.roles.schemas import Scope

app = typer.Typer(help="User roles.", no_args_is_help=True)


@app.callback()
def roles() -> None:
    """User roles."""


async def run_grant(db: Database, email: str, role: str, scope: Scope | None) -> str:
    user, changed = await service.grant_role(db, email, role, scope)
    verb = "granted to" if changed else "already held by"
    return f"Role {role} {verb} {user['email']}"


async def _grant(email: str, role: str, scope: Scope | None) -> str:
    client = make_client(get_settings().mongodb_url)
    try:
        return await run_grant(database_of(client), email, role, scope)
    finally:
        await client.close()


@app.command("grant-role")
def grant_role(
    email: Annotated[str, typer.Option(help="E-mail of the user.")],
    role: Annotated[
        str, typer.Option(help="moderator, editor, admin, park_admin, hut_keeper or guide.")
    ],
    scope_type: Annotated[
        str | None, typer.Option(help="area or poi (park_admin, hut_keeper).")
    ] = None,
    scope_id: Annotated[str | None, typer.Option(help="UUID of the area or poi.")] = None,
) -> None:
    """Give a role to a user; every grant is written to the audit log."""
    try:
        scope = (
            Scope(type=scope_type, id=uuid.UUID(scope_id))  # type: ignore[arg-type]
            if scope_type or scope_id
            else None
        )
        typer.echo(asyncio.run(_grant(email, role, scope)))
    except (ValueError, AppError) as exc:
        message = exc.message if isinstance(exc, AppError) else str(exc)
        typer.echo(f"Error: {message}", err=True)
        raise typer.Exit(1) from exc

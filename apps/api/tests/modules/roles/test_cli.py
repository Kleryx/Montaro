"""`roles grant-role`: grants a role and writes the audit log."""

import asyncio
import re
import uuid
from typing import Any

import pytest
from montaro_api.core.db import CODEC_OPTIONS, Database, make_client
from montaro_api.modules.roles import cli
from tests.factories import area_factory, user_factory
from typer.testing import CliRunner

from .conftest import audit_roles, roles_in_db

runner = CliRunner()


@pytest.fixture
def use_test_db(db: Database, mongo_available: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """The command opens its own client, so point it at the test database."""
    monkeypatch.setattr(cli, "make_client", lambda url: make_client(mongo_available))
    monkeypatch.setattr(
        cli, "database_of", lambda client: client.get_database(db.name, codec_options=CODEC_OPTIONS)
    )


async def invoke(*args: str) -> Any:
    # The command calls asyncio.run, so it must not run inside the test's event loop.
    return await asyncio.to_thread(runner.invoke, cli.app, ["grant-role", *args])


async def test_grants_the_role_and_audits(db: Database, use_test_db: None) -> None:
    user = await user_factory(db, email="ana@exemplu.ro")
    result = await invoke("--email", "ana@exemplu.ro", "--role", "admin")
    assert result.exit_code == 0, result.output
    assert "granted to ana@exemplu.ro" in result.output
    assert await roles_in_db(db, user["_id"]) == [("admin", None, None)]
    [entry] = await audit_roles(db)
    assert entry["action"] == "roles.grant"
    assert entry["actor_id"] is None
    assert entry["target_id"] == str(user["_id"])
    assert entry["before"] == {"roles": []}
    assert entry["after"]["roles"] == [{"role": "admin", "scope": None}]
    assert entry["after"]["source"] == "cli"


async def test_email_is_matched_ignoring_case_and_the_command_is_repeatable(
    db: Database, use_test_db: None
) -> None:
    user = await user_factory(db, email="Dan@Exemplu.ro")
    assert (await invoke("--email", "DAN@exemplu.RO", "--role", "moderator")).exit_code == 0
    again = await invoke("--email", "dan@exemplu.ro", "--role", "moderator")
    assert again.exit_code == 0
    assert "already held" in again.output
    assert await roles_in_db(db, user["_id"]) == [("moderator", None, None)]
    assert len(await audit_roles(db)) == 1  # the repeat changed nothing


async def test_scoped_role(db: Database, use_test_db: None) -> None:
    user = await user_factory(db, email="parc@exemplu.ro")
    area = await area_factory(db)
    result = await invoke(
        "--email", "parc@exemplu.ro", "--role", "park_admin",
        "--scope-type", "area", "--scope-id", str(area["_id"]),
    )  # fmt: skip
    assert result.exit_code == 0, result.output
    assert await roles_in_db(db, user["_id"]) == [("park_admin", "area", area["_id"])]


async def test_errors_exit_with_a_message_and_change_nothing(
    db: Database, use_test_db: None
) -> None:
    user = await user_factory(db, email="ana@exemplu.ro")
    for args, text in [
        (["--email", "nobody@exemplu.ro", "--role", "admin"], "No user"),
        (["--email", "ana@exemplu.ro", "--role", "superuser"], "role"),
        (["--email", "ana@exemplu.ro", "--role", "park_admin"], "scope"),
        (["--email", "ana@exemplu.ro", "--role", "admin", "--scope-type", "area",
          "--scope-id", str(uuid.uuid4())], "scope"),
        (["--email", "ana@exemplu.ro", "--role", "park_admin", "--scope-type", "area",
          "--scope-id", "not-a-uuid"], ""),
    ]:  # fmt: skip
        result = await invoke(*args)
        assert result.exit_code == 1, args
        assert text.lower() in result.output.lower(), (args, result.output)
    assert await roles_in_db(db, user["_id"]) == []
    assert await audit_roles(db) == []


def test_the_command_is_registered_under_the_roles_group() -> None:
    from montaro_api.cli import app

    result = runner.invoke(app, ["roles", "grant-role", "--help"])
    assert result.exit_code == 0
    # In CI, Rich colours the help text; the ANSI codes split "--email", so strip them first.
    plain = re.sub(r"\x1b\[[0-9;]*m", "", result.output)
    assert "--email" in plain

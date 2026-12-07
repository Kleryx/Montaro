"""`python -m montaro_api.cli ai_search ai-eval --live`: accuracy of the AI search on the real
provider. `--record` saves the responses as the fixtures the CI replay test uses."""

import asyncio
import json
from pathlib import Path
from typing import Annotated, Any

import typer

from montaro_api.modules.ai_search.evaluation import (
    CASES_FILE,
    RECORDED_FILE,
    Outcome,
    accuracy,
    load_cases,
    run_case,
)
from montaro_api.modules.ai_search.llm import LLMNotConfiguredError, llm_client

app = typer.Typer(help="AI search.", no_args_is_help=True)


async def _evaluate(cases_file: Path) -> tuple[list[Outcome], dict[str, Any], str]:
    llm = llm_client()
    outcomes: list[Outcome] = []
    raw: dict[str, Any] = {}
    for case in load_cases(cases_file):
        outcome, response = await run_case(llm, case)
        outcomes.append(outcome)
        if response is not None:
            raw[case.id] = response
    return outcomes, raw, llm.model


@app.command("ai-eval")
def ai_eval(
    live: Annotated[bool, typer.Option("--live", help="Call the real provider.")] = False,
    record: Annotated[bool, typer.Option("--record", help="Save responses as fixtures.")] = False,
    cases: Annotated[Path, typer.Option(help="The evaluation set (YAML).")] = CASES_FILE,
    output: Annotated[Path, typer.Option(help="Where --record writes.")] = RECORDED_FILE,
) -> None:
    """Run the evaluation set against the configured model and report the accuracy."""
    if not live:
        typer.echo("Pass --live to call the real provider (it costs money).", err=True)
        raise typer.Exit(2)
    try:
        outcomes, raw, model = asyncio.run(_evaluate(cases))
    except LLMNotConfiguredError as exc:
        typer.echo("MONTARO_AI_API_KEY is not set.", err=True)
        raise typer.Exit(1) from exc
    for outcome in outcomes:
        if not outcome.passed:
            detail = outcome.error or json.dumps(outcome.got, ensure_ascii=False, sort_keys=True)
            typer.echo(f"FAIL {outcome.case.id}: {detail}")
    passed, total = accuracy(outcomes)
    typer.echo(f"{model}: {passed}/{total} cases produce the expected filters")
    if record:
        missing = [o.case.id for o in outcomes if o.case.id not in raw]
        payload = {"model": model, "source": "recorded", "responses": raw}
        output.write_text(
            json.dumps(payload, ensure_ascii=False, indent=1, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        typer.echo(f"Recorded {len(raw)} responses to {output}")
        if missing:
            typer.echo(f"No response for: {', '.join(missing)}", err=True)
            raise typer.Exit(1)

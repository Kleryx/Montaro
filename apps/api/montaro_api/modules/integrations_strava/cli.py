"""`python -m montaro_api.cli integrations_strava strava-subscribe`: creates the webhook subscription."""

import asyncio

import typer

from montaro_api.core.http import http_client
from montaro_api.modules.integrations.settings import get_integrations_settings
from montaro_api.modules.integrations_strava.settings import get_strava_settings

app = typer.Typer(help="Strava integration.", no_args_is_help=True)

PUSH_SUBSCRIPTIONS_URL = "https://www.strava.com/api/v3/push_subscriptions"


async def _subscribe(callback_url: str) -> str:
    settings = get_strava_settings()
    async with http_client() as client:
        response = await client.post(
            PUSH_SUBSCRIPTIONS_URL,
            data={
                "client_id": settings.client_id,
                "client_secret": settings.client_secret,
                "callback_url": callback_url,
                "verify_token": settings.webhook_verify_token,
            },
        )
    if response.status_code >= 400:
        raise typer.BadParameter(f"Strava answered {response.status_code}: {response.text[:300]}")
    return str(response.json().get("id"))


@app.command("strava-subscribe")
def strava_subscribe(
    api_url: str = typer.Option(
        None, help="Public base URL of the API; defaults to MONTARO_INTEGRATIONS_PUBLIC_API_URL."
    ),
) -> None:
    """Create the webhook subscription (one per Strava application)."""
    settings = get_strava_settings()
    if not (settings.client_id and settings.client_secret and settings.webhook_verify_token):
        typer.echo("Strava is not configured (client id, secret and webhook verify token).", err=True)
        raise typer.Exit(1)
    base = (api_url or get_integrations_settings().public_api_url or "").rstrip("/")
    if not base:
        typer.echo("Give --api-url or set MONTARO_INTEGRATIONS_PUBLIC_API_URL.", err=True)
        raise typer.Exit(1)
    callback = f"{base}/api/v1/integrations/strava/events?token={settings.webhook_verify_token}"
    subscription_id = asyncio.run(_subscribe(callback))
    typer.echo(f"Strava subscription created: {subscription_id}")

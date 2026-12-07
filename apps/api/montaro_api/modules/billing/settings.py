"""Billing settings, read from `MONTARO_BILLING_*` environment variables.

Without them the provider is "not configured" and the API answers `503 provider_not_configured`;
nothing is guessed and no key lives in the code.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class BillingSettings(BaseSettings):
    model_config = module_settings_config("billing")

    stripe_secret_key: str | None = None
    stripe_webhook_secret: str | None = None
    price_monthly_id: str | None = None
    price_yearly_id: str | None = None
    stripe_api_url: str = "https://api.stripe.com"
    # How old a signed webhook may be before it is rejected (replay protection).
    webhook_tolerance_s: int = 300

    def price_id(self, plan_id: str) -> str | None:
        return {
            "supporter_monthly": self.price_monthly_id,
            "supporter_yearly": self.price_yearly_id,
        }.get(plan_id)


@lru_cache
def get_billing_settings() -> BillingSettings:
    return BillingSettings()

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
    # App Store and Google Play, through RevenueCat (issue #746). The secret API key reads a
    # subscriber; the webhook must carry exactly `revenuecat_webhook_auth` in `Authorization`.
    revenuecat_secret_key: str | None = None
    revenuecat_webhook_auth: str | None = None
    revenuecat_api_url: str = "https://api.revenuecat.com"
    # The RevenueCat entitlement that means Montaro Plus.
    revenuecat_entitlement_id: str = "plus"
    # Store product ids per plan, comma-separated (App Store and Google Play ids differ).
    store_monthly_product_ids: str = ""
    store_yearly_product_ids: str = ""

    def price_id(self, plan_id: str) -> str | None:
        return {
            "plus_monthly": self.price_monthly_id,
            "plus_yearly": self.price_yearly_id,
        }.get(plan_id)

    def store_plan(self, product_id: str | None) -> str | None:
        """`plus_monthly` or `plus_yearly` for a store product id, `None` when it is unknown."""
        if not product_id:
            return None
        for plan_id, ids in (
            ("plus_monthly", self.store_monthly_product_ids),
            ("plus_yearly", self.store_yearly_product_ids),
        ):
            if product_id in {part.strip() for part in ids.split(",") if part.strip()}:
                return plan_id
        return None


@lru_cache
def get_billing_settings() -> BillingSettings:
    return BillingSettings()

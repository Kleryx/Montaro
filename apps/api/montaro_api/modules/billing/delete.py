"""Account deletion: the subscription is cancelled at Stripe, then the record goes.

If Stripe cannot be reached the error is raised, so the account is kept and the deletion retried:
the person must never be left paying for an account that no longer exists.

A purchase in the App Store or Google Play cannot be cancelled by Montaro: only the person can,
in the store. The mobile app says so before the account is deleted.
"""

import uuid

from montaro_api.core.db import Database
from montaro_api.modules.billing import stripe_client
from montaro_api.modules.billing.schema import SUBSCRIPTIONS
from montaro_api.modules.billing.service import ACTIVE_STATUSES
from montaro_api.modules.billing.settings import get_billing_settings

# Statuses for which Stripe may still charge the customer.
BILLABLE = ACTIVE_STATUSES | {"past_due", "unpaid", "incomplete"}


async def delete_user_data(db: Database, user_id: uuid.UUID) -> None:
    sub = await db[SUBSCRIPTIONS].find_one({"user_id": user_id})
    if sub is None:
        return
    subscription_id = sub.get("stripe_subscription_id")
    if subscription_id and sub.get("status") in BILLABLE:
        await stripe_client.cancel_subscription(get_billing_settings(), subscription_id)
    await db[SUBSCRIPTIONS].delete_many({"user_id": user_id})

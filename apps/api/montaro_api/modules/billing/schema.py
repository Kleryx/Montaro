"""Collection of subscriptions (the SQL migration `billing_0001` of issue #100).

`store_subscription` (issue #746) holds the App Store / Google Play purchase, read from
RevenueCat, in the same document: one user, one Plus, whichever side it was bought on.

One document per user: the SQL primary key `user_id` becomes a unique index. The Stripe ids are
looked up by the webhook, so they are indexed too (sparse: a subscription may not have one yet).
"""

from pymongo import ASCENDING, IndexModel

SUBSCRIPTIONS = "subscriptions"

_UUID = {"bsonType": "binData"}
_STR_OR_NULL = {"bsonType": ["string", "null"]}

VALIDATORS = {
    SUBSCRIPTIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "user_id", "status", "updated_at"],
            "properties": {
                "_id": _UUID,
                "user_id": _UUID,
                "stripe_customer_id": _STR_OR_NULL,
                "stripe_subscription_id": _STR_OR_NULL,
                "plan_id": _STR_OR_NULL,
                "status": {"bsonType": "string"},
                "current_period_end": {"bsonType": ["date", "null"]},
                "updated_at": {"bsonType": "date"},
                # Time of the newest Stripe event applied; older events are ignored.
                "last_event_at": {"bsonType": ["date", "null"]},
                # The App Store / Google Play purchase, read from RevenueCat (issue #746).
                "store_subscription": {
                    "bsonType": ["object", "null"],
                    "properties": {
                        "store": {"bsonType": "string"},
                        "product_id": _STR_OR_NULL,
                        "plan_id": _STR_OR_NULL,
                        "status": {"enum": ["active", "trialing", "expired"]},
                        "expires_at": {"bsonType": ["date", "null"]},
                        "will_renew": {"bsonType": "bool"},
                        "billing_issue": {"bsonType": "bool"},
                        "sandbox": {"bsonType": "bool"},
                        "synced_at": {"bsonType": "date"},
                    },
                },
            },
        }
    }
}

INDEXES = {
    SUBSCRIPTIONS: [
        IndexModel([("user_id", ASCENDING)], name="uq_subscriptions_user_id", unique=True),
        IndexModel(
            [("stripe_subscription_id", ASCENDING)],
            name="ix_subscriptions_stripe_subscription_id",
            sparse=True,
        ),
        IndexModel(
            [("stripe_customer_id", ASCENDING)],
            name="ix_subscriptions_stripe_customer_id",
            sparse=True,
        ),
    ]
}

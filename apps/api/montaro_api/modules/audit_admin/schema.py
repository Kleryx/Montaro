"""Indexes for the audit filters; the collection and its validator live in `core/schema.py`.

The base index on `created_at` serves the date range. Each filter gets a compound index that ends
in `created_at`, so the newest-first listing of a filtered view does not sort in memory.
"""

from pymongo import DESCENDING, IndexModel

from montaro_api.core import models as m

INDEXES = {
    m.AUDIT_LOG: [
        IndexModel([("actor_id", 1), ("created_at", DESCENDING)], name="ix_audit_log_actor"),
        IndexModel([("action", 1), ("created_at", DESCENDING)], name="ix_audit_log_action"),
        IndexModel(
            [("target_type", 1), ("target_id", 1), ("created_at", DESCENDING)],
            name="ix_audit_log_target",
        ),
    ]
}

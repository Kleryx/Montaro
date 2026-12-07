"""The FastAPI dependency `require_trust_quota(action)`."""

from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends

from montaro_api.core.db import Database, get_db
from montaro_api.core.security import CurrentUser, get_current_user
from montaro_api.modules.trust import service
from montaro_api.modules.trust.service import Action, TrustQuota


def require_trust_quota(action: Action) -> Callable[..., Awaitable[TrustQuota]]:
    """Dependency: the user's trust level and the checks for `new` accounts.

    The route calls `quota.enforce(text, creating=...)` once it knows the text and whether the
    request creates something (updating one's own review is not a new review)."""

    async def dependency(
        user: Annotated[CurrentUser, Depends(get_current_user)],
        db: Annotated[Database, Depends(get_db)],
    ) -> TrustQuota:
        level = await service.user_level(db, user.id)
        return TrustQuota(db, user.id, action, level, user.locale)

    return dependency

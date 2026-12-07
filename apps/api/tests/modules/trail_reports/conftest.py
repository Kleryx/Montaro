"""Fixtures for the trail reports tests."""

import pytest
from montaro_api.modules.trust import service as trust_service


@pytest.fixture(autouse=True)
def regular_users(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests cover the module's own limits: users here are `regular`, not new accounts
    (#119). The limits for new accounts are tested in `tests/modules/trust`."""

    async def regular(*_: object, **__: object) -> str:
        return "regular"

    monkeypatch.setattr(trust_service, "user_level", regular)

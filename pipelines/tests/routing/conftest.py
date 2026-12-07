"""The `graphhopper` marker: tests that need a running GraphHopper (`MONTARO_GH_URL`)."""

import pytest


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers", "graphhopper: needs a running GraphHopper, set MONTARO_GH_URL to run it"
    )

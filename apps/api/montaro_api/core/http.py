"""Outgoing HTTP clients. Every external call goes through a module's client built here."""

from typing import Any

import httpx

USER_AGENT = "Montaro/0.1 (+https://github.com/Kleryx/montaro)"
DEFAULT_TIMEOUT_S = 10.0


def http_client(**kwargs: Any) -> httpx.AsyncClient:
    headers = {"User-Agent": USER_AGENT, **kwargs.pop("headers", {})}
    kwargs.setdefault("timeout", DEFAULT_TIMEOUT_S)
    return httpx.AsyncClient(headers=headers, **kwargs)

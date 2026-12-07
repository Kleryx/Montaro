"""HTTP for imports: fixed User-Agent and retries after 5, 25 and 125 seconds."""

import time
from collections.abc import Callable, Sequence
from typing import Any

import httpx

USER_AGENT = "Montaro-Import/1.0 (+https://github.com/Kleryx/montaro)"
RETRY_DELAYS_S: Sequence[float] = (5, 25, 125)


class NetworkUnavailableError(RuntimeError):
    """The server could not be reached after every retry."""


def make_client(**kwargs: Any) -> httpx.Client:
    headers = {"User-Agent": USER_AGENT, **kwargs.pop("headers", {})}
    kwargs.setdefault("timeout", httpx.Timeout(30.0, read=120.0))
    kwargs.setdefault("follow_redirects", True)
    return httpx.Client(headers=headers, **kwargs)


def with_retries[T](
    action: Callable[[], T],
    *,
    sleep: Callable[[float], None] = time.sleep,
    delays: Sequence[float] = RETRY_DELAYS_S,
) -> T:
    """Run `action`, retrying on transport errors and HTTP 5xx; then NetworkUnavailableError."""
    last: Exception | None = None
    for attempt in range(len(delays) + 1):
        if attempt:
            sleep(delays[attempt - 1])
        try:
            return action()
        except httpx.TransportError as exc:
            last = exc
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code < 500:
                raise
            last = exc
    raise NetworkUnavailableError(str(last)) from last

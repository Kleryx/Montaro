"""Work that must not keep a request waiting, and reads that can run together (#1412).

`in_background` runs after the answer is on its way: notifications, e-mail, push. A failure is
logged and never reaches the person, who already has a truthful answer about their own action.
`together` starts independent database calls at once, so they cost one round trip, not one each.
"""

import asyncio
from collections.abc import Awaitable, Callable, Coroutine
from functools import wraps
from typing import Any

import structlog

log = structlog.get_logger(__name__)

# The event loop keeps only weak references to tasks: without this set one could vanish midway.
_running: set[asyncio.Task[Any]] = set()


def start(work: Coroutine[Any, Any, Any], name: str) -> None:
    """Starts `work` and returns at once. An exception is logged under `name`."""

    async def guarded() -> None:
        try:
            await work
        except Exception:  # noqa: BLE001 - nobody is waiting for the result
            log.warning("background_work_failed", work=name, exc_info=True)

    task = asyncio.create_task(guarded(), name=name)
    _running.add(task)
    task.add_done_callback(_running.discard)


def in_background[**P](
    function: Callable[P, Coroutine[Any, Any, None]],
) -> Callable[P, Coroutine[Any, Any, None]]:
    """Awaiting the decorated function only starts it."""

    @wraps(function)
    async def wrapper(*args: P.args, **kwargs: P.kwargs) -> None:
        start(function(*args, **kwargs), function.__name__)

    return wrapper


async def drain(timeout: float = 10) -> None:
    """Waits for the work already started, and for what that work starts; called when the API
    stops."""
    loop = asyncio.get_running_loop()
    deadline = loop.time() + timeout
    while _running and (left := deadline - loop.time()) > 0:
        await asyncio.wait(set(_running), timeout=left)
    if _running:
        log.warning("background_work_unfinished", count=len(_running))


async def together(*work: Awaitable[Any]) -> list[Any]:
    """Runs everything at once and returns the results in order. Every call is left to finish;
    then the first exception, in the order of the arguments, is raised. So a check written first
    still decides the error, as it did when the calls ran one after the other."""
    results = await asyncio.gather(*work, return_exceptions=True)
    for result in results:
        if isinstance(result, BaseException):
            raise result
    return list(results)

"""Request context: X-Request-ID, access log and a last-resort 500 handler."""

import time
import uuid

import structlog
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from montaro_api.core.errors import error_response
from montaro_api.core.logging import get_logger

log = get_logger("montaro.request")


def _request_id(scope: Scope) -> str:
    candidate = Headers(scope=scope).get("x-request-id", "")
    try:
        return str(uuid.UUID(candidate))
    except ValueError:
        return str(uuid.uuid4())


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = _request_id(scope)
        scope.setdefault("state", {})["request_id"] = request_id
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(
            request_id=request_id, method=scope["method"], path=scope["path"]
        )
        started = time.perf_counter()
        status = 500
        response_started = False

        async def send_with_id(message: Message) -> None:
            nonlocal status, response_started
            if message["type"] == "http.response.start":
                response_started = True
                status = message["status"]
                MutableHeaders(scope=message)["X-Request-ID"] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        except Exception:
            log.exception("unhandled_error")
            if response_started:
                raise
            status = 500
            response = error_response(
                "internal_error",
                500,
                "Internal server error.",
                headers={"X-Request-ID": request_id},
            )
            await response(scope, receive, send)
        finally:
            duration_ms = round((time.perf_counter() - started) * 1000, 1)
            log.info("request", status=status, duration_ms=duration_ms)

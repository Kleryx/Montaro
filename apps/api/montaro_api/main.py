"""FastAPI application: routers discovered from `modules/*/router.py`, mounted under /api/v1."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from montaro_api import __version__
from montaro_api.core.background import drain
from montaro_api.core.config import get_settings
from montaro_api.core.errors import install_error_handlers
from montaro_api.core.errors_tracking import init_error_tracking
from montaro_api.core.logging import configure_logging
from montaro_api.core.metrics import install_metrics
from montaro_api.core.middleware import RequestContextMiddleware
from montaro_api.core.registry import MODULES_PACKAGE, collect_routers
from montaro_api.core.security import csrf_protect, load_session_backend
from montaro_api.core.security_headers import SecurityHeadersMiddleware

API_PREFIX = "/api/v1"


def include_api_router(app: FastAPI, router: APIRouter) -> None:
    app.include_router(router, prefix=API_PREFIX, dependencies=[Depends(csrf_protect)])


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    await drain()  # the notifications already started are still sent


def create_app(modules_package: str = MODULES_PACKAGE) -> FastAPI:
    settings = get_settings()
    configure_logging()
    init_error_tracking()
    app = FastAPI(
        title="Muntaro API",
        version=__version__,
        openapi_url=f"{API_PREFIX}/openapi.json",
        docs_url="/api/docs",
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.session_backend = load_session_backend()
    install_error_handlers(app)
    for _, router in collect_routers(modules_package):
        include_api_router(app, router)
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID", "Retry-After"],
    )
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)
    install_metrics(app)
    return app


app = create_app()

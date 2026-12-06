"""Discovery of module extension files: router.py, jobs.py, cli.py, export.py, delete.py,
moderation.py, schema.py. Modules are the packages under `montaro_api.modules`, alphabetically."""

import importlib
import pkgutil
import uuid
from collections.abc import Awaitable, Callable, Mapping
from types import ModuleType
from typing import Any, Protocol, cast

import typer
from fastapi import APIRouter

from montaro_api.core.db import Database

MODULES_PACKAGE = "montaro_api.modules"

JobFunction = Callable[..., Awaitable[Any]]
ExportFunction = Callable[[Database, uuid.UUID], Awaitable[dict[str, Any]]]
DeleteFunction = Callable[[Database, uuid.UUID], Awaitable[None]]
ModerationHandler = Callable[..., Awaitable[Any]]


class RouterExtension(Protocol):
    router: APIRouter


class JobsExtension(Protocol):
    JOBS: list[JobFunction]
    CRON_JOBS: list[Any]


class CliExtension(Protocol):
    app: typer.Typer


class ExportExtension(Protocol):
    export_user_data: ExportFunction


class DeleteExtension(Protocol):
    delete_user_data: DeleteFunction


class ModerationExtension(Protocol):
    HANDLERS: Mapping[str, ModerationHandler]


def module_names(package: str = MODULES_PACKAGE) -> list[str]:
    pkg = importlib.import_module(package)
    return sorted(m.name for m in pkgutil.iter_modules(pkg.__path__) if m.ispkg)


def load_extension(
    module: str, extension: str, package: str = MODULES_PACKAGE
) -> ModuleType | None:
    name = f"{package}.{module}.{extension}"
    try:
        return importlib.import_module(name)
    except ModuleNotFoundError as exc:
        if exc.name == name:
            return None
        raise


def _extensions(extension: str, package: str) -> list[tuple[str, ModuleType]]:
    found = []
    for module in module_names(package):
        loaded = load_extension(module, extension, package)
        if loaded is not None:
            found.append((module, loaded))
    return found


def collect_routers(package: str = MODULES_PACKAGE) -> list[tuple[str, APIRouter]]:
    routers = []
    for module, ext in _extensions("router", package):
        router = getattr(ext, "router", None)
        if not isinstance(router, APIRouter):
            raise TypeError(f"{module}/router.py must export `router: APIRouter`")
        routers.append((module, router))
    return routers


def collect_jobs(package: str = MODULES_PACKAGE) -> tuple[list[JobFunction], list[Any]]:
    jobs: list[JobFunction] = []
    crons: list[Any] = []
    for _, ext in _extensions("jobs", package):
        jobs_ext = cast(JobsExtension, ext)
        jobs.extend(getattr(jobs_ext, "JOBS", []))
        crons.extend(getattr(jobs_ext, "CRON_JOBS", []))
    return jobs, crons


def collect_cli(package: str = MODULES_PACKAGE) -> list[tuple[str, typer.Typer]]:
    apps = []
    for module, ext in _extensions("cli", package):
        app = getattr(ext, "app", None)
        if not isinstance(app, typer.Typer):
            raise TypeError(f"{module}/cli.py must export `app: typer.Typer`")
        apps.append((module, app))
    return apps


def collect_exporters(package: str = MODULES_PACKAGE) -> dict[str, ExportFunction]:
    return {m: cast(ExportExtension, e).export_user_data for m, e in _extensions("export", package)}


def collect_deleters(package: str = MODULES_PACKAGE) -> dict[str, DeleteFunction]:
    return {m: cast(DeleteExtension, e).delete_user_data for m, e in _extensions("delete", package)}


def collect_moderation_handlers(package: str = MODULES_PACKAGE) -> dict[str, ModerationHandler]:
    handlers: dict[str, ModerationHandler] = {}
    for module, ext in _extensions("moderation", package):
        for target, handler in cast(ModerationExtension, ext).HANDLERS.items():
            if target in handlers:
                raise ValueError(f"moderation target {target!r} declared twice (in {module})")
            handlers[target] = handler
    return handlers


def collect_schemas(package: str = MODULES_PACKAGE) -> list[tuple[str, ModuleType]]:
    """Modules' `schema.py`: `VALIDATORS` and `INDEXES` for their own collections."""
    return _extensions("schema", package)

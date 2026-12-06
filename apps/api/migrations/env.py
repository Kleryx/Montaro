"""Alembic environment: async engine, metadata from core models and every module's models.py."""

import asyncio
import importlib
import pkgutil
from logging.config import fileConfig

import montaro_api.modules
from alembic import context
from montaro_api.core.config import get_settings
from montaro_api.core.models import Base, include_object
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

config = context.config
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    fileConfig(config.config_file_name)


def import_module_models() -> None:
    for module in pkgutil.iter_modules(montaro_api.modules.__path__):
        if module.ispkg:
            try:
                importlib.import_module(f"montaro_api.modules.{module.name}.models")
            except ModuleNotFoundError as exc:
                if exc.name != f"montaro_api.modules.{module.name}.models":
                    raise


import_module_models()
target_metadata = Base.metadata


def database_url() -> str:
    return config.get_main_option("sqlalchemy.url") or get_settings().database_url


def run_migrations_offline() -> None:
    context.configure(
        url=database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        include_object=include_object,
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(
        connection=connection, target_metadata=target_metadata, include_object=include_object
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = database_url()
    engine = async_engine_from_config(section, prefix="sqlalchemy.", poolclass=pool.NullPool)
    async with engine.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())

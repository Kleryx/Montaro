.PHONY: setup lint format typecheck test dev dev-app dev-geo down down-clean logs db-migrate db-reset ci

setup:
	pnpm install
	uv sync

lint:
	pnpm lint
	uv run ruff check .

format:
	pnpm format
	uv run ruff format .

typecheck:
	pnpm typecheck
	uv run mypy apps/api pipelines packages/geo-py

test:
	pnpm test
	uv run pytest

dev:
	docker compose up -d --wait --wait-timeout 60 db redis s3 mailpit
	docker compose run --rm s3-init

dev-app:
	docker compose --profile app up -d

dev-geo:
	docker compose --profile geo up -d

down:
	docker compose --profile app --profile geo down

down-clean:
	docker compose --profile app --profile geo down -v

logs:
	docker compose --profile app --profile geo logs -f --tail=100

db-migrate:
	uv run --package montaro-api alembic -c apps/api/alembic.ini upgrade heads

db-reset:
	uv run --package montaro-api alembic -c apps/api/alembic.ini downgrade base
	uv run --package montaro-api alembic -c apps/api/alembic.ini upgrade heads

# The same checks as the `js` and `python` CI jobs (needs `make dev` for the database tests).
ci:
	pnpm install --frozen-lockfile
	pnpm lint
	pnpm typecheck
	pnpm test
	pnpm --filter @montaro/i18n check
	uv sync --frozen
	uv run ruff check .
	uv run ruff format --check .
	uv run mypy apps/api pipelines packages/geo-py
	uv run python tools/check_migrations.py
	uv run pytest --cov=montaro_api --cov=montaro_pipelines --cov=montaro_geo --cov-fail-under=75 --junitxml=.pytest_cache/ci-report.xml
	uv run python tools/ci/check_no_db_skips.py .pytest_cache/ci-report.xml

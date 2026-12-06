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

ci:
	@echo "Neimplementat: vezi issue-ul de fundație corespunzător"
	@exit 1

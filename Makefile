.PHONY: setup lint format typecheck test dev down db-migrate db-reset ci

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

dev down db-migrate db-reset ci:
	@echo "Neimplementat: vezi issue-ul de fundație corespunzător"
	@exit 1

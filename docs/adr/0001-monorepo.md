# ADR 0001: Monorepo și convenții de foldere

- Stare: acceptat
- Issue: #19

## Context

Montaro se construiește de la zero de mai mulți agenți AI care lucrează în paralel. Fiecare zonă a aplicației are nevoie de un loc stabil, ca agenții să nu modifice aceleași fișiere.

## Decizii

- **Un singur monorepo, fără microservicii.** Un API, o aplicație web, o aplicație mobilă și pipeline-uri de date, în același repo.
- **pnpm 10 (workspaces) pentru TypeScript și uv (workspace) pentru Python.** Scripturile comune rulează cu `pnpm -r` și `uv run`; nu folosim Turborepo, Nx sau alt orchestrator.
- **Node 24 și Python 3.13.**
- ~~Baza de date: PostgreSQL 17 cu PostGIS 3.5.~~ Înlocuită de **MongoDB 8** prin [ADR 0002](0002-mongodb.md). Cache și cozi: **Redis 7**.
- **API: FastAPI** (Python), REST cu OpenAPI.
- **Web: Next.js 16** cu React, TypeScript strict și MapLibre GL JS.
- **Mobil: React Native cu Expo**, cu SQLite local.
- **Hartă: MapLibre**, tile-uri servite de **Martin** și fișiere **PMTiles**.
- **Rutare: GraphHopper.**
- Stocare de fișiere compatibilă S3; dezvoltare locală cu Docker Compose.

## Convenții de foldere

Toate issues-urile folosesc aceste căi.

| Ce | Unde |
| --- | --- |
| Modul backend | `apps/api/montaro_api/modules/<modul>/` cu `router.py`, `models.py`, `schemas.py`, `service.py`, `settings.py`, `jobs.py`, `export.py`, `delete.py`, `moderation.py`, `cli.py` (doar cele necesare) |
| Teste backend | `apps/api/tests/modules/<modul>/` |
| Schema bazei de date | `apps/api/montaro_api/modules/<modul>/schema.py` (ADR 0002; înlocuiește migrațiile Alembic) |
| Feature web | `apps/web/src/features/<feature>/` |
| Rută web | `apps/web/src/app/[locale]/<ruta>/` |
| Teste E2E web | `apps/web/e2e/<feature>.spec.ts`, cu fixture-uri în `apps/web/e2e/fixtures/<feature>/` |
| Feature mobil | `apps/mobile/src/features/<feature>/`; ecrane în `apps/mobile/app/` |
| Traduceri | `packages/i18n/locales/{ro,en}/<namespace>.json`, câte un namespace pe feature |
| Pipeline | `pipelines/montaro_pipelines/<domeniu>/`; teste în `pipelines/tests/<domeniu>/` |

## Pachete

- TypeScript: `@montaro/config` (configurări comune TypeScript, ESLint, Prettier), `@montaro/tokens`, `@montaro/ui`, `@montaro/i18n`, `@montaro/geo`, `@montaro/map-style`, `@montaro/safety-data`.
- Python: `montaro-api` (`montaro_api`), `montaro-pipelines` (`montaro_pipelines`), `montaro-geo` (`montaro_geo`, în `packages/geo-py`).

## Consecințe

- `make setup`, `make lint`, `make typecheck` și `make test` rulează totul dintr-un singur loc.
- Testele Python rulează cu `--import-mode=importlib`, pentru că mai multe pachete au fișiere de test cu același nume.
- mypy verifică codul pachetelor Python; folderele `tests/` sunt excluse din mypy din același motiv.

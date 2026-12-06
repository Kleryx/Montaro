# AGENTS.md – Montaro

Reguli pentru agenții care implementează issues-urile Montaro. Ordinea în care se iau taskurile, etichetele de stare (`in-lucru`, `finalizat`), branch-urile și lista de verificare dinainte de merge sunt în `CLAUDE.md`; acolo `CLAUDE.md` are prioritate.

## Ce este Montaro

Montaro este o aplicație web și mobilă de drumeții pentru munții din România: hartă, descoperire de trasee, planificare, înregistrare și siguranță. Interfața e în română (implicit) și engleză.

## Cum lucrezi pe un issue

- Un issue = un PR. Lucrezi doar în căile din secțiunea „Unde lucrezi” a issue-ului.
- Nu poți cere lămuriri, deci aplici exact deciziile din issue. Dacă ceva lipsește, alegi varianta cea mai restrictivă și o notezi în PR la „Limitări”.
- Titlul PR-ului: `#N Titlul issue-ului` (formatul din `CLAUDE.md`).
- Corpul PR-ului urmează `.github/pull_request_template.md`: `Closes #N`, criteriile „Gata când” bifate, comenzile rulate și limitările.

## Comenzi

| Comandă | Ce face |
| --- | --- |
| `make setup` | Instalează dependențele Node (pnpm) și Python (uv). |
| `make dev` | Pornește serviciile locale (bază de date, Redis, stocare, e-mail); vine în issue-ul #21. |
| `make dev-app` | Pornește și API-ul și web-ul în Docker; vine în issue-ul #21. |
| `make dev-geo` | Pornește serviciile de hartă și rutare; vine în issue-ul #21. |
| `make down` | Oprește serviciile, păstrând datele; vine în issue-ul #21. |
| `make test` | Rulează toate testele (Vitest și pytest). |
| `make lint` | ESLint pe pachetele TS și ruff pe Python. |
| `make typecheck` | `tsc` pe pachetele TS și mypy strict pe Python. |
| `make format` | Prettier și `ruff format`. |
| `make db-migrate` | Aplică migrațiile; vine în issue-ul #22. |
| `make db-reset` | Recreează baza de date de dezvoltare; vine în issue-ul #22. |
| `pnpm --filter @montaro/web dev\|test\|test:e2e` | Aplicația web: server de dezvoltare, teste, teste E2E; vine în issue-ul #24. |
| `uv run --package montaro-api pytest` | Testele API-ului. |
| `uv run --package montaro-pipelines pytest` | Testele pipeline-urilor. |
| `uv run --package montaro-api alembic upgrade heads` | Aplică toate ramurile de migrații; vine în issue-ul #22. |

## Structura

```text
montaro/
├── apps/        api (FastAPI), web (Next.js), mobile (Expo)
├── packages/    config, tokens, ui, i18n, geo, map-style, safety-data, geo-py
├── pipelines/   pipeline-urile de date (OSM, relief, importuri)
├── infra/       docker, postgres, martin, graphhopper, caddy, scripts
├── tools/       teste și unelte pentru tot repo-ul
├── content/     conținut editorial în Markdown
├── data/        date descărcate local, ignorate de git
└── docs/        adr, produs, api
```

Convențiile de foldere (din `docs/adr/0001-monorepo.md`):

- modul backend: `apps/api/montaro_api/modules/<modul>/` cu `router.py`, `models.py`, `schemas.py`, `service.py`, `settings.py`, `jobs.py`, `export.py`, `delete.py`, `moderation.py`, `cli.py` (doar cele necesare); teste în `apps/api/tests/modules/<modul>/`; migrații `apps/api/migrations/versions/<modul>_NNNN_<descriere>.py`;
- feature web: `apps/web/src/features/<feature>/`; rută `apps/web/src/app/[locale]/<ruta>/`; E2E `apps/web/e2e/<feature>.spec.ts`; fixture-uri `apps/web/e2e/fixtures/<feature>/`;
- feature mobil: `apps/mobile/src/features/<feature>/`; ecrane în `apps/mobile/app/`;
- traduceri: `packages/i18n/locales/{ro,en}/<namespace>.json`, câte un namespace pe feature;
- pipeline: `pipelines/montaro_pipelines/<domeniu>/`; teste în `pipelines/tests/<domeniu>/`.

## Reguli de produs

Exemple corecte și greșite pentru fiecare: `docs/produs/reguli.md`.

1. Nu inventa trasee, condiții sau alerte. Datele lipsă se arată ca „necunoscut”.
2. Niciun traseu nu e declarat sigur. Nimic nu încurajează riscul sau competiția periculoasă.
3. Fără scraping din platforme proprietare și fără API-uri neoficiale. Respectă licențele și atribuirea OSM („© OpenStreetMap contributors”).
4. Locația și activitățile sunt private implicit.
5. Fără instrucțiuni tehnice de cățărare sau de salvare din avalanșă.
6. Fără succes fals: furnizor neconfigurat → eroare explicită (`503 provider_not_configured`), niciodată un rezultat inventat.

## Reguli tehnice

- TypeScript strict, fără `any`. Zod validează orice răspuns API pe client.
- Python cu tipuri, mypy strict.
- SQL doar parametrizat.
- Niciun secret în repo.
- Orice apel HTTP extern trece prin clientul modulului și e simulat în teste (`respx` în Python, MSW în web). Testele unitare nu folosesc rețeaua.
- Codul și comentariile sunt în engleză; documentația și textele de produs sunt în română.

## API

Rezumat din `docs/api/conventii.md` (fișierul vine în issue-ul #23):

- prefix `/api/v1`, JSON în `snake_case`;
- erori: `{"error": {"code", "message", "details"}}`;
- paginare cu cursor: `limit` implicit 20, maximum 100;
- unități SI: metri, secunde, °C, km/h;
- coordonate GeoJSON `[lon, lat]`; timpi ISO 8601 în UTC;
- `null` înseamnă „necunoscut”.

## Baza de date și migrații

- Fiecare modul are propria ramură Alembic. Prima migrație a modulului `x` are `revision = "x_0001"`, `down_revision = "0001_base"` și `branch_labels = ("x",)`.
- Următoarele continuă ramura: `x_0002` cu `down_revision = "x_0001"`.
- Dependențele între module se declară cu `depends_on`.
- Se rulează mereu `alembic upgrade heads` (toate ramurile).

Exemplu complet, `apps/api/migrations/versions/trails_0001_create_trails.py`:

```python
"""Create the trails table.

Revision ID: trails_0001
Revises: 0001_base
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "trails_0001"
down_revision: str | None = "0001_base"
branch_labels: Sequence[str] | None = ("trails",)
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "trails",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("length_m", sa.Float(), nullable=True),
    )
    op.create_index("ix_trails_name", "trails", ["name"])


def downgrade() -> None:
    op.drop_index("ix_trails_name", table_name="trails")
    op.drop_table("trails")
```

## Puncte de extensie descoperite automat

Nu înregistrezi nimic manual: aplicația găsește singură aceste fișiere.

- `modules/<m>/router.py`: variabila `router`.
- `modules/<m>/jobs.py`: `JOBS` și `CRON_JOBS`.
- `modules/<m>/cli.py`: `app` (Typer).
- `modules/<m>/export.py`: `async def export_user_data(session, user_id) -> dict`.
- `modules/<m>/delete.py`: `async def delete_user_data(session, user_id) -> None`.
- `modules/<m>/moderation.py`: `HANDLERS`.
- Pașii de import OSM: `pipelines/montaro_pipelines/osm/steps/step_NN_*.py`.
- Comenzile pipeline: fișiere `cmd_*.py`.
- „Sloturile” web și mobile: componente stub create de un issue anterior și implementate de alt issue. Nu le muta și nu le redenumi.

## Traduceri

- Câte un namespace pe feature. `common.json` se schimbă doar în issues de fundație.
- Folosește ș și ț cu virgulă, niciodată ş și ţ cu sedilă.
- Plurale ICU românești cu `one`, `few`, `other`: „1 traseu”, „2 trasee”, „20 de trasee”, „101 trasee”.
- Acordul marcajelor: „bandă roșie”, „cruce albastră”, „triunghi roșu”, „punct galben”.

## Design și accesibilitate

- Harta pe primul loc.
- Utilizabil cu o mână: acțiunile principale stau jos pe ecranele mici.
- Lizibil în soare (tema „Soare”) și cu temă întunecată.
- WCAG 2.2 AA, ținte de atingere de cel puțin 44×44 px.
- Informația nu se transmite doar prin culoare.

## Teste

- Backend: pytest pe o bază PostGIS reală (`montaro_test`).
- Web: Vitest, Testing Library și MSW; Playwright cu API-ul simulat prin `page.route` și fixture-uri JSON.
- Mobil: Jest și Testing Library.
- Pipeline: fixture-uri OSM XML mici.
- Fiecare PR adaugă testele numite în issue.

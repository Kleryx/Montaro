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
| `make db-migrate` | Creează sau actualizează colecțiile, validatoarele și indexurile MongoDB. |
| `make db-reset` | Șterge și recreează baza de date de dezvoltare (refuzat în producție). |
| `pnpm --filter @montaro/web dev\|test\|test:e2e` | Aplicația web: server de dezvoltare, teste, teste E2E; vine în issue-ul #24. |
| `uv run --package montaro-api pytest` | Testele API-ului. |
| `uv run --package montaro-pipelines pytest` | Testele pipeline-urilor. |
| `uv run pytest -n auto` | Toate testele Python, în paralel (pytest-xdist); așa rulează și CI-ul. |

## Structura

```text
montaro/
├── apps/        api (FastAPI), web (Next.js), mobile (Expo)
├── packages/    config, tokens, ui, i18n, geo, map-style, safety-data, geo-py
├── pipelines/   pipeline-urile de date (OSM, relief, importuri)
├── infra/       docker, martin, graphhopper, caddy, scripts
├── tools/       teste și unelte pentru tot repo-ul
├── content/     conținut editorial în Markdown
├── data/        date descărcate local, ignorate de git
└── docs/        adr, produs, api
```

Convențiile de foldere (din `docs/adr/0001-monorepo.md`):

- modul backend: `apps/api/montaro_api/modules/<modul>/` cu `router.py`, `models.py`, `schemas.py`, `service.py`, `settings.py`, `jobs.py`, `export.py`, `delete.py`, `moderation.py`, `cli.py`, `schema.py` (doar cele necesare); teste în `apps/api/tests/modules/<modul>/`;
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

Baza de date este **MongoDB** (ADR 0002). Nu există migrații SQL: schema e declarată în cod și aplicată cu `make db-migrate` (`python -m montaro_api.cli db init`), care e idempotent.

- Colecțiile de bază, validatoarele `$jsonSchema` și indexurile sunt în `apps/api/montaro_api/core/schema.py`; numele colecțiilor și valorile permise sunt în `core/models`.
- Un modul își declară colecțiile în `modules/<m>/schema.py`, cu `VALIDATORS` și `INDEXES`. Sunt descoperite automat. Un nume de colecție declarat de două ori e o eroare.
- Documentele noi se creează cu `models.new_document(colectie, ...)`, care pune `_id` (UUID), valorile implicite, `created_at`/`updated_at` și `name_normalized`. La actualizare, folosește `models.touch({...})` în `$set`.
- Geometriile sunt GeoJSON `[lon, lat]`, cu index `2dsphere`.
- O schimbare de structură care cere transformarea datelor existente se face într-o comandă `cli.py` a modulului, idempotentă, rulată o singură dată la deploy.

Exemplu complet, `apps/api/montaro_api/modules/trails/schema.py`:

```python
"""Collections of the trails module."""

from pymongo import ASCENDING, GEOSPHERE, IndexModel

VALIDATORS = {
    "trail_reports": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["_id", "trail_id", "kind", "created_at"],
            "properties": {
                "trail_id": {"bsonType": "binData"},
                "kind": {"enum": ["blocked", "marking", "other"]},
                "location": {"bsonType": ["object", "null"]},
            },
        }
    }
}

INDEXES = {
    "trail_reports": [
        IndexModel([("trail_id", ASCENDING)], name="ix_trail_reports_trail_id"),
        IndexModel([("location", GEOSPHERE)], name="ix_trail_reports_location", sparse=True),
    ]
}
```

## Puncte de extensie descoperite automat

Nu înregistrezi nimic manual: aplicația găsește singură aceste fișiere.

- `modules/<m>/router.py`: variabila `router`.
- `modules/<m>/jobs.py`: `JOBS` și `CRON_JOBS`.
- `modules/<m>/cli.py`: `app` (Typer).
- `modules/<m>/export.py`: `async def export_user_data(db, user_id) -> dict`.
- `modules/<m>/delete.py`: `async def delete_user_data(db, user_id) -> None`.
- `modules/<m>/schema.py`: `VALIDATORS` și `INDEXES` pentru colecțiile modulului.
- `modules/<m>/moderation.py`: `HANDLERS`.
- Pașii de import OSM: `pipelines/montaro_pipelines/osm/steps/step_NN_*.py`.
- Comenzile pipeline: fișiere `cmd_*.py`.
- „Sloturile” web și mobile: componente stub create de un issue anterior și implementate de alt issue. Nu le muta și nu le redenumi.

## Note de testare (bug-uri și idei)

Echipa notează bug-uri și idei din aplicația web cu butonul flotant (gândăcelul din colțul din dreapta jos, vizibil doar pentru rolul `admin`). Fiecare notă are textul, tipul (`bug`, `idea`, `other`), URL-ul paginii și contextul interfeței. Notele sunt în colecția `feedback_notes`, cu statusul `nou`, `preluat`, `rezolvat` sau `respins`. Se văd și în `/admin/feedback`.

Un agent le citește fără browser, din `apps/api`:

```bash
uv run python -m montaro_api.cli feedback_notes list --status nou --format markdown
```

Pentru fiecare notă pe care o transformă în issue, o marchează, ca să nu fie luată de două ori:

```bash
uv run python -m montaro_api.cli feedback_notes mark <id> --status preluat --issue <url-issue>
```

Comenzile scriu în baza din `MONGODB_URL`. `--format json` dă aceleași note ca JSON.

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

- Backend: pytest pe un MongoDB real. Fiecare test primește o bază goală cu schema aplicată (fixture-ul `db`). Baza e creată o singură dată pentru fiecare worker și golită după fiecare test (`conftest.py` din rădăcină), deci un test nu poate depinde de datele altui test.
- Web: Vitest, Testing Library și MSW; Playwright cu API-ul simulat prin `page.route` și fixture-uri JSON.
- Mobil: Jest și Testing Library.
- Pipeline: fixture-uri OSM XML mici.
- Fiecare PR adaugă testele numite în issue.

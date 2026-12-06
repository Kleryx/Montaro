# ADR 0002: MongoDB în locul PostgreSQL/PostGIS

- Stare: acceptat
- Data: 2026-12-06
- Înlocuiește: decizia „Baza de date: PostgreSQL 17 cu PostGIS 3.5” din ADR 0001

## Decizie

Echipa a decis ca baza de date a Montaro să fie **MongoDB 8**, în locul PostgreSQL 17 cu PostGIS 3.5. Accesul se face din API cu driverul oficial **PyMongo** (API-ul asincron `AsyncMongoClient`). SQLAlchemy, GeoAlchemy2, asyncpg și Alembic au fost scoase.

Decizia a fost luată în cunoștință de cauză. Consecințele de mai jos au fost prezentate înainte și acceptate.

## De ce

Decizia aparține lui Teo, ca owner al proiectului. Motivele sunt:

- preferă MongoDB pentru acest proiect;
- are mai multă experiență cu MongoDB decât cu PostgreSQL/PostGIS, deci poate întreține, depana și opera baza de date singur.

Decizia e finală. Agenții nu propun revenirea la PostgreSQL și nu reintroduc SQLAlchemy, Alembic sau PostGIS. O schimbare ar cere un ADR nou, cerut explicit de owner.

## Ce se schimbă

- **Schema** e declarată în cod. Pentru fiecare colecție există un validator `$jsonSchema` și indexurile ei. Totul e în `apps/api/montaro_api/core/schema.py` (colecțiile de bază) și în `modules/<m>/schema.py` (colecțiile modulelor). Se aplică cu `make db-migrate` (`python -m montaro_api.cli db init`), care e idempotent.
- **Migrațiile Alembic dispar.** Când o schimbare cere transformarea datelor existente, se face printr-o comandă `cli.py` a modulului, idempotentă.
- **Tabelele devin colecții** cu aceleași nume și câmpuri. Cheile UUID devin `_id`, salvate ca UUID BSON standard. Jurnalul de audit și problemele de import folosesc ObjectId.
- **Geometriile** sunt GeoJSON `[lon, lat]`, cu indexuri `2dsphere` (interogări `$geoIntersects`, `$near`, `$geoWithin`).
- **Constrângerile CHECK** devin reguli în validatoare: `enum`, `minimum`, `minLength`. Unicitatea se asigură prin indexuri unice. Unicitatea email-ului fără diferență între litere mari și mici se face prin câmpul `email_lower`.
- **Ce făceau înainte funcțiile și trigger-ele SQL se face acum în aplicație:**
  - `name_normalized` e calculat la scriere de `core/text.normalize`, cu aceleași reguli ca fostul `montaro_normalize`.
  - `updated_at` e setat de `models.touch`.
  - Valorile implicite sunt puse de `models.new_document`.
- **Jurnalul de audit** rămâne append-only prin convenție. Codul doar inserează. Singurele excepții sunt `forget_actor` (golește legătura cu utilizatorul la ștergerea contului) și `purge_expired` (șterge intrările mai vechi de 730 de zile). Trigger-ul SQL care impunea asta în bază nu are echivalent în MongoDB.
- **Martin** nu mai citește din baza de date. Tile-urile vectoriale se servesc din fișiere PMTiles generate de pipeline-uri.
- **Dezvoltare și CI:** serviciul `db` folosește imaginea `mongo:8.0` pe portul 27017. Variabilele `DATABASE_URL` și `DATABASE_URL_TEST` sunt înlocuite de `MONGODB_URL` și `MONGODB_URL_TEST`, iar numele bazei de date e calea din URL. Testele primesc câte o bază nouă pentru fiecare test, cu schema aplicată, ștearsă la final.

## Consecințe acceptate

- **Backlog-ul trebuie revizuit.** Majoritatea issues-urilor deschise descriu tabele SQL, migrații Alembic, funcții PostGIS (`ST_*`), indexuri GiST, `pg_trgm` sau surse Martin din PostGIS. Ele trebuie rescrise pentru MongoDB înainte de a fi preluate.
- **Operațiile geografice complexe se mută în Python** (pipeline-uri și `packages/geo-py`, de exemplu cu Shapely) sau se calculează în avans. Aici intră tăierea și unirea traseelor, lungimile geodezice, profilele de altitudine și distanța de-a lungul traseului. MongoDB oferă doar interogări de intersecție, includere și apropiere.
- **Căutarea fuzzy** (`pg_trgm`) nu are echivalent direct. Căutarea folosește `name_normalized`, cu prefix sau regex ancorat, sau MongoDB Atlas Search dacă baza e găzduită în Atlas.
- **Tranzacțiile** între mai multe documente cer un replica set. Codul nu trebuie să se bazeze pe ele fără o decizie separată.
- **Găzduire:** Render nu oferă MongoDB gestionat. Se folosește MongoDB Atlas, unde planul gratuit M0 are 512 MB, sau un server propriu.

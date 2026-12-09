# ADR 0003: Găzduire pe server propriu cu Docker, nu pe Render

- Stare: acceptat (direcția); furnizorul și data mutării se confirmă la lansare
- Data: 2026-12-10

## Decizie

Montaro va rula în producție pe **server propriu închiriat, cel mai probabil la Hetzner**, cu
**Docker Compose**: configurarea din `infra/prod/` (Caddy cu TLS automat, API, worker, web, Martin,
GraphHopper, Redis, MongoDB, pipeline-uri și `scheduler`), plus `infra/backup/` și
`infra/monitoring/`.

**Render e doar temporar.** Ce rulează acum acolo (API-ul, Martin din `infra/render/`) rămâne până
la mutare, dar nu se construiește nimic nou care să depindă de Render.

## De ce

Decizia aparține lui Teo, ca owner al proiectului:

- Render devine scump pe măsură ce crește traficul și numărul de servicii (API, worker, Martin,
  joburi programate), iar planurile ieftine nu au disc permanent;
- un server închiriat are cost fix pe lună, indiferent câte servicii rulează pe el;
- configurarea Docker de producție există deja în repo (`infra/prod/`), deci mutarea nu cere
  o arhitectură nouă.

## Ce înseamnă pentru agenți

- Serviciile noi se adaugă în `infra/prod/docker-compose.prod.yml`, nu ca servicii Render.
- Joburile programate merg în `infra/scheduler/crontab` (serviciul `scheduler`), nu în Render
  Cron Jobs.
- Un serviciu care are nevoie de disc permanent (de exemplu date meteo descărcate, PMTiles locale)
  e posibil: volumele Docker se păstrează între actualizări.
- `infra/render/` și pașii pentru Render din `docs/operare/harti-si-tile-uri.md` rămân până la
  mutare, marcați ca temporari. Nu se șterg înainte ca producția să ruleze pe server.
- Ca peste tot în repo: fără chei, parole, IP-uri de server sau ID-uri de cont în fișiere.
  Valorile reale stau în `.env`-ul de pe server (`infra/prod/env.example` arată doar numele lor).
- Docker nu se pornește local (dezvoltarea locală folosește `.claude/dev.sh`); Docker e pentru
  server.

## Consecințe

- **Cost:** un server fix pe lună în loc de facturare pe servicii. Dimensiunile țintă sunt în
  `infra/prod/README.md` (staging 4 vCPU / 8 GB, producție 8 vCPU / 32 GB).
- **Operare:** echipa răspunde de actualizări de sistem, firewall, backup și monitorizare
  (`infra/backup/`, `infra/monitoring/`). Ce trebuie făcut de om (închirierea serverului, DNS,
  chei) se trece în issues `human-todo`.
- **Vremea:** cu server propriu, a doua sursă meteo pentru valorile pe care MET Norway nu le are
  pentru România (rafale, șanse de ploaie, limita de îngheț) poate rula pe același server, fără
  abonament: fie Open-Meteo găzduit de noi (cod open source, date ECMWF/DWD cu licență deschisă),
  fie procesarea modelului DWD ICON-EU în `scheduler`. API-ul public gratuit Open-Meteo nu se
  folosește în producție, pentru că e doar pentru uz necomercial. Alegerea între cele două
  variante e o decizie separată.
- **MongoDB:** `infra/prod/` are MongoDB în Docker, cu backup din `infra/backup/`. Atlas rămâne
  o variantă (ADR 0002); alegerea se face la mutare.

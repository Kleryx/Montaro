# Performanță: bugete și cum le verifici

Bugetele de performanță ale Montaro (issue #224). Fiecare are o verificare automată.

## Bugete

| Ce | Buget | Unde se verifică |
| --- | --- | --- |
| LCP pe mobil, 4G lent simulat | p75 < 2,5 s (mediana a 3 rulări în CI) | `tools/perf/lighthouserc.perf.json`, jobul `lighthouse-perf` |
| JavaScript pe pagina de traseu | < 250 KiB (comprimat, transferat) | același fișier, `resource-summary:script:size` |
| `GET /api/v1/search` | p95 < 300 ms la 50 cereri/s | `tools/k6/search.js` |
| `GET /api/v1/trails/{slug}` | p95 < 300 ms la 100 cereri/s | `tools/k6/trail.js` |
| Tile-uri vectoriale din cache | p95 < 100 ms la 500 cereri/s | `tools/k6/tiles.js` |
| Erori sub încărcare | < 1% din cereri, > 99% din verificări trec | toate scenariile k6 |

„4G lent” înseamnă RTT 150 ms, 1,6 Mbps și CPU încetinit de 4 ori: profilul mobil implicit al
Lighthouse.

## Cache pentru tile-uri

`infra/caddy/tiles.caddy` stabilește `Cache-Control` pe domeniul tile-urilor:

- **cu `?v=<data_version>`**: `public, max-age=604800, immutable` (7 zile). Clientul pune în URL
  `data_version` din `/api/v1/map/config`; la date noi se schimbă versiunea, deci și URL-ul.
- **fără `?v=`**: `public, max-age=300` (5 minute), ca un client vechi să nu păstreze date vechi.

Caddy înlocuiește antetul primit de la Martin (`defer`).

**Încă neactivat.** #224 nu are voie să modifice `infra/caddy/Caddyfile` și
`infra/prod/docker-compose.prod.yml`. Pentru activare trebuie:

- în `Caddyfile`, în blocul `{$TILES_DOMAIN}`, după antetele CORS: `import tiles.caddy`;
- în `docker-compose.prod.yml`, la serviciul `caddy`, montarea
  `- ../caddy/tiles.caddy:/etc/caddy/tiles.caddy:ro`.
 Testul este
`tools/tests/test_tiles_cache.py`: partea statică rulează peste tot, iar partea cu un Caddy real
rulează în jobul `caddy-cache` (sau local, cu `caddy` în `PATH` ori `CADDY_BIN`).

### CDN (de făcut de un om)

În Cloudflare, pentru domeniul tile-urilor, o regulă de cache care respectă antetele originii
(„Respect origin Cache-Control”) și include query string-ul în cheia de cache. Altfel `?v=`
nu separă versiunile.

## Cum rulezi

### Lighthouse

```bash
NEXT_PUBLIC_API_URL=http://localhost:8787 pnpm --filter @montaro/web build
npx --yes @lhci/cli@0.15.1 autorun --config=tools/perf/lighthouserc.perf.json
```

Pornește singur serverul simulat (`tools/mock-api`) și aplicația pe portul 3000. Linkurile spre rapoarte apar
la final, ca la `.lighthouserc.json`.

### k6, verificarea scenariilor

```bash
tools/k6/tests/smoke.sh
```

Rulează fiecare scenariu o singură dată (`--vus 1 --iterations 1`) pe serverul simulat și
verifică că profilul de încărcare refuză producția. Cere `k6` și `node`.

### k6, încărcare

**Niciodată pe producție.** `tools/k6/lib/config.js` refuză profilul `load` pe orice host care
nu e `localhost`, `127.0.0.1` sau un subdomeniu `staging`.

```bash
PROFILE=load BASE_URL=https://staging.api.exemplu.ro k6 run tools/k6/search.js
```

Variabile: `BASE_URL`, `TILES_URL` (implicit `$BASE_URL/tiles`), `DATA_VERSION` (implicit
din `/api/v1/map/config`), `TRAIL_SLUGS` (listă separată prin virgulă), `DURATION` (implicit
`2m`). Din GitHub: workflow-ul „Performanță”, „Run workflow”, cu URL-ul de staging.

Pragurile sunt în scripturi: k6 iese cu cod diferit de zero când un buget nu e respectat.

## Când se rulează

- verificarea scenariilor k6 și testul de cache Caddy: la fiecare PR care schimbă `tools/k6`,
  `tools/perf`, `infra/caddy` sau workflow-ul, săptămânal și la cerere;
- Lighthouse: săptămânal (luni la 04:00 UTC) și la cerere, nu pe PR-uri, cât timp aplicația
  nu respectă bugetele (vezi mai jos);
- testul de încărcare: doar manual, pe staging.

## Rezultate de referință

### Lighthouse, 8 decembrie 2026, commit c7a8907 (local, 3 rulări, mediana)

| Pagină | LCP | JavaScript transferat |
| --- | --- | --- |
| `/map` (explorare) | 3,6 s (3,3–4,1 s) | nemăsurat (bugetul e doar pentru traseu) |
| `/trails/poiana-cabana-exemplu` | 4,4 s | 703 KiB |

Ambele pagini depășesc bugetul de LCP, iar pagina de traseu depășește de aproape trei ori
bugetul de JavaScript. Bugetele rămân cele țintă; reducerea lor e o lucrare separată.

### k6

Încă nu există un staging. Primele rezultate de încărcare se trec aici după prima rulare pe
staging, cu data și commit-ul.

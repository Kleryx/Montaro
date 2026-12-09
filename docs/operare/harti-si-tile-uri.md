# Hărți și tile-uri: setup-ul practic

Documentul descrie cum ajunge harta din date brute pe ecran: ce fișiere generăm, unde le ținem, cine
le servește și ce variabile leagă totul. **Aici nu se pun chei, parole, token-uri sau adrese
private.** Valorile reale stau doar în panourile serviciilor (Cloudflare, Render, Vercel) și în
`.env` local, care nu intră în git.

## Pe scurt

```
date (OSM, Copernicus DEM, MongoDB)
  → montaro-pipelines                     generează fișiere .pmtiles în data/tiles/
  → Cloudflare R2, bucket montaro-tiles   le ține; nu sunt citite direct din browser
  → Martin pe Render                      le citește prin HTTP range și servește tile-uri, sprite, fonturi
  → API (GET /api/v1/map/config)          spune clienților ce straturi există și la ce adresă
  → web (MapLibre) și mobil               desenează harta
```

## Straturile (fișiere PMTiles)

Numele fișierului e id-ul sursei din Martin și din API (`SOURCES` în
`apps/api/montaro_api/modules/mapconfig/service.py`). Un strat al cărui fișier lipsește apare în API
ca `null`, iar clienții îl ascund.

| Sursă | Ce conține | Cum se generează | Stare |
| --- | --- | --- | --- |
| `basemap` | harta de bază (OSM) | `montaro-pipelines tiles basemap` | în R2 |
| `trails` | traseele active din MongoDB | `pipelines/montaro_pipelines/tiles/trails.py` (`write_pmtiles`) | în R2 |
| `trailheads`, `pois` | puncte de plecare și puncte de interes | `pipelines/montaro_pipelines/tiles/points.py` (`write_pmtiles`) | în R2 |
| `terrain` | relief 3D (raster DEM) | `montaro-pipelines tiles terrain` | în R2 |
| `slope` | panta | `montaro-pipelines tiles slope` | în R2 |
| `satellite` | harta de satelit: EOX Sentinel-2 cloudless 2016 (CC BY 4.0), raster JPEG, zoom 5–14 | `montaro-pipelines tiles satellite --confirm-license` | nu există încă: generarea și urcarea în R2 sunt în Human-todo |
| `contours` | curbe de nivel, zoom 11–16 | `montaro-pipelines tiles contours` | în R2, parțial (989/2800 bucăți, 2026-12-09); restul se generează |
| `alerts`, `hazards`, `signal` | straturi viitoare | – | nu există încă |

- Comenzile se rulează din rădăcina repo-ului cu `uv run --package montaro-pipelines montaro-pipelines …`.
  Rezultatul ajunge în `data/tiles/` (folderul `data/` nu intră în git).
- `terrain`, `slope` și `contours` au nevoie de DEM: `montaro-pipelines dem download` descarcă
  Copernicus DEM 30 m (bucket public AWS, fără cont) în `data/dem/tiles/`. `contours` mai cere GDAL
  (`gdal_contour`) instalat local.
- `satellite` e o copie unică a stratului EOX Sentinel-2 cloudless **2016** pentru România (#643).
  Doar anul 2016 are licența CC BY 4.0; straturile EOX din 2018 încoace sunt CC BY-NC-SA (necomerciale)
  și nu se folosesc. Comanda descarcă tile-urile pe rând, cu pauză (`--delay`, implicit 0,1 s), într-un
  cache local (`data/tiles/satellite-cache/`), deci o rulare întreruptă continuă de unde a rămas.
  Până la zoom 14 sunt circa 234 000 de tile-uri. Fără `--confirm-license` comanda refuză să pornească:
  un om confirmă întâi cu EOX licența și copierea (vezi issue-ul Human-todo). Browserul nu cere niciodată
  tile-uri de la EOX; fișierul se servește din R2 prin Martin. Atribuirea apare pe hartă cât timp stratul
  e activ: „EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus
  Sentinel data 2016 & 2017)”.
- Straturile citite din MongoDB (`trails`, `trailheads`, `pois`) au nevoie de `MONGODB_URL` în `.env`.
  Atenție: local și live folosesc aceeași bază Atlas, deci generarea tile-urilor citește din ea, dar
  importurile o modifică. Un import nu se rulează din laptop fără acordul echipei.
- `contours` e cel mai lung pas, de ordinul orelor. Rulează în paralel (`--workers N`, implicit
  toate core-urile) și salvează pe parcurs în `data/tiles/contours-work/`: curbele fiecărui tile
  DEM și tile-urile fiecărei bucăți z11 (un tile z11 cu toți descendenții până la z16). Se poate
  opri oricând cu Ctrl+C sau `kill` (procesele se opresc imediat), iar aceeași comandă rulată
  din nou continuă de unde a rămas și pierde doar bucățile în lucru. `kill -STOP <pid>` / `kill -CONT <pid>` pun pe pauză și
  reiau fără nicio pierdere, dar nu supraviețuiesc unei reporniri. `--fresh` șterge munca
  salvată. Pentru un laptop folosibil în timpul rulării: `nice -n 10 … --workers 6`.
- `contours` se poate genera pe zone, câte o grupă montană: `--bbox vest,sud,est,nord`. La
  fiecare rulare, `contours.pmtiles` se asamblează din toate bucățile terminate până atunci, deci
  acoperirea crește de la o zonă la alta. Bucățile salvate se șterg abia când e gata toată țara.
  Zone aproximative (bucățile z11 au ~15 × 14 km, deci zona iese puțin mai mare):

  | Grupă | `--bbox` |
  | --- | --- |
  | Bucegi | `25.33,45.30,25.62,45.53` |
  | Piatra Craiului | `25.15,45.47,25.30,45.60` |
  | Făgăraș | `24.30,45.45,25.10,45.72` |
  | Retezat | `22.70,45.28,23.05,45.45` |
  | Parâng | `23.35,45.28,23.80,45.45` |
  | Rodnei | `24.40,47.45,25.15,47.65` |
  | Ceahlău | `25.88,46.90,26.05,47.02` |
  | Apuseni (Bihor–Vlădeasa) | `22.55,46.35,23.00,46.85` |

- Un fișier se scrie mai întâi ca `<nume>.pmtiles.partial` și se redenumește abia la final. Un
  `.partial` rămas după o oprire se poate șterge.
- Licențe: datele OSM sunt © contribuitorii OpenStreetMap (ODbL), iar DEM-ul e Copernicus. Atribuirea
  o trimite API-ul (`attribution` din map config) și o afișează clienții.

## Cloudflare R2

- Bucket: `montaro-tiles`. Fișierele stau în rădăcina lui, cu numele sursei: `basemap.pmtiles`,
  `trails.pmtiles` etc.
- Accesul public e pornit prin domeniul `r2.dev` al bucket-ului. Adresa lui e
  `MONTARO_TILES_BASE_URL` (o găsești în Cloudflare → R2 → `montaro-tiles` → Settings). Bucket-ul
  nu are nevoie de CORS, pentru că doar Martin citește fișierele.
- Contul de Cloudflare e al echipei, iar accesul îl dă owner-ul. Nu se pun în repo token-uri, chei
  S3 de R2 sau ID-ul contului.

### Cum urci un fișier

Ai nevoie de `wrangler` logat în contul echipei (`npx -y wrangler@latest login`).

- **Fișiere sub ~300 MB** (`trails`, `trailheads`, `pois`):

  ```bash
  npx -y wrangler@latest r2 object put montaro-tiles/trails.pmtiles --file data/tiles/trails.pmtiles --content-type application/octet-stream --remote
  ```

- **Fișiere mari** (`basemap`, `terrain`, `slope`, `contours`, de la sute de MB la câțiva GB):
  `r2 object put` refuză fișierele de peste ~300 MB. Le urcăm prin upload multipart, în bucăți de
  50 MiB, în unul din două moduri:
  1. cu o cheie S3 pentru R2 (Cloudflare → R2 → Manage API tokens, doar pentru `montaro-tiles`,
     ținută doar local) și orice client S3 (`aws s3 cp` sau `rclone`) cu endpoint-ul R2 al contului;
  2. printr-un Worker temporar, cum am făcut la primele urcări: un Worker cu binding R2 pe
     `montaro-tiles`, care primește bucățile și apelează `createMultipartUpload`, `uploadPart` și
     `complete`. E protejat de un token generat local și pus ca secret al Worker-ului. După urcare,
     Worker-ul se șterge (`npx -y wrangler@latest delete --name <nume> --force`), iar token-ul se
     aruncă. Codul nu stă în repo, pentru că e de unică folosință.
- Verificare: `curl -sI -H "Range: bytes=0-15" "$MONTARO_TILES_BASE_URL/basemap.pmtiles"` trebuie
  să răspundă `206`.

## Martin

Martin servește tile-urile, sprite-ul `montaro` și fonturile. Imaginea se construiește din
`infra/docker/martin.Dockerfile`, care include sprite-urile din `packages/map-style/sprites/svg` și
fonturile din `packages/map-style/fonts`.

| Unde | Configurare | Ce citește |
| --- | --- | --- |
| Render (acum) | `infra/render/martin.yaml` | fișierele din R2, prin `${MONTARO_TILES_BASE_URL}/<sursă>.pmtiles` |
| Server propriu (mai târziu) | `infra/prod/martin.yaml` | fișierele de pe disc |
| Local (Docker) | `infra/martin/config.yaml` | `/data/tiles` montat din `data/tiles/` |

- Pașii pentru Render sunt în `infra/render/README.md`.
- **Un strat nou** se adaugă la `pmtiles.sources` în `infra/render/martin.yaml` abia după ce fișierul
  lui e în R2. Altfel Martin nu pornește. Urmează deploy-ul serviciului Martin pe Render.
- Variabilele serviciului Martin pe Render: `MONTARO_TILES_BASE_URL`, `MONTARO_WEB_ORIGIN` (originea
  web-ului, pentru CORS) și `PORT=3000`.
- Planul gratuit Render: 512 MB RAM (cache Martin de 128 MB). Serviciul adoarme când nu are trafic,
  deci prima cerere după pauză e lentă.

## API și web

| Unde | Variabilă | Rol |
| --- | --- | --- |
| API (Render) | `MONTARO_MAPCONFIG_TILES_PUBLIC_URL` | adresa publică a lui Martin, trimisă clienților |
| API (Render) | `MONTARO_MAPCONFIG_MARTIN_INTERNAL_URL` | adresa de unde API-ul citește catalogul lui Martin |
| Web local | `NEXT_PUBLIC_TILES_URL` | Martin local (`http://localhost:3001`, din `.env.example`) |
| Web | `MONTARO_TILES_BASE_URL` | originea lui Martin permisă în CSP; local, implicit `http://localhost:3001` |

- `GET /api/v1/map/config` întoarce `sources` (adresa fiecărui strat sau `null`), `sprite`, `glyphs`,
  `attribution` și `max_bounds`. Web-ul și mobilul iau de aici tot, deci la un strat nou nu se
  schimbă nimic în clienți dacă stilul îl cunoaște deja.
- Stilul hărții (straturi, culori, iconițe) e în `packages/map-style` și îl folosesc atât web-ul, cât
  și mobilul.
- Valorile reale ale variabilelor stau doar în panourile Render și Vercel. Modelul local e
  `.env.example`.

## S3 local (MinIO) și alte bucket-uri

- `.env.example` definește un S3 local (MinIO, `http://localhost:9000`) cu bucket-urile
  `montaro-data`, `montaro-media`, `montaro-tiles` și `montaro-exports`. Cheile de acolo sunt doar
  pentru dezvoltare locală și nu funcționează nicăieri altundeva.
- În producție, media, exporturile și backup-urile folosesc tot un S3 compatibil. Setup-ul backup-ului
  e în `docs/operare/backup.md` și `infra/backup/` (cu `backup.env.example`).

## Ce e încă de făcut

- `terrain`, `slope` și `contours` sunt în `infra/render/martin.yaml`. `contours` e încă parțial: după ce
  se generează restul bucăților, fișierul complet se urcă în R2 peste cel vechi (același nume), fără
  altă schimbare în Martin.
- Variabilele de pe Render și verificarea finală sunt în issue-ul Human-todo #435.
- Regula de cache Cloudflare pentru tile-uri e în Human-todo #498.

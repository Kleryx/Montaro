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
| `trails` | traseele active din MongoDB, inclusiv urcările pe vârfuri aprobate în admin (desenate doar pe porțiunea mersă, cu marcajul traseului urmat acolo); după o aprobare, fișierul trebuie regenerat și urcat ca să apară pe hartă | `pipelines/montaro_pipelines/tiles/trails.py` (`write_pmtiles`) | în R2 |
| `trailheads`, `pois` | puncte de plecare și puncte de interes | `pipelines/montaro_pipelines/tiles/points.py` (`write_pmtiles`) | în R2 |
| `terrain` | relief 3D (raster DEM) | `montaro-pipelines tiles terrain` | în R2 |
| `slope` | panta | `montaro-pipelines tiles slope` | în R2 |
| `satellite` | harta de satelit: mozaic propriu Copernicus Sentinel-2 L2A, vara anului ales, fără nori (#644); înainte, copia EOX 2016 (#643). Raster JPEG, zoom 5–14 | `montaro-pipelines tiles satellite --source sentinel2 --year <an>` | în R2 (`satellite.pmtiles`, ~2,5 GB, vara 2025), urcat pe 13.12.2026 |
| `contours` | curbe de nivel, zoom 11–16 | `montaro-pipelines tiles contours` | în R2, toată țara (2800/2800 bucăți, 1,29 milioane de curbe, ~1,3 GB, 2026-12-10) |
| `alerts`, `hazards`, `signal` | straturi viitoare | – | nu există încă |
| vreme (`weather/…`) | prognoza ECMWF: temperatură, vânt, precipitații, nori, pe 48 de ore | `montaro-pipelines tiles weather` | nu există încă: rularea programată, urcarea în R2 și CORS sunt în Human-todo #674 (vezi „Vremea” mai jos) |
| zăpadă (`snow/…`) | acoperirea cu zăpadă din imagini satelit Copernicus (HR-S&I), la munți, cu data imaginii; norii rămân „necunoscut” | `montaro-pipelines snow update` | nu există încă: contul CDSE, prima rulare, urcarea în R2 și cron-ul sunt în Human-todo (vezi „Zăpada” mai jos) |

- Comenzile se rulează din rădăcina repo-ului cu `uv run --package montaro-pipelines montaro-pipelines …`.
  Rezultatul ajunge în `data/tiles/` (folderul `data/` nu intră în git).
- `terrain`, `slope` și `contours` au nevoie de DEM: `montaro-pipelines dem download` descarcă
  Copernicus DEM 30 m (bucket public AWS, fără cont) în `data/dem/tiles/`. `contours` mai cere GDAL
  (`gdal_contour`) instalat local.
- `satellite`, sursa implicită (`--source sentinel2`, #644): mozaicul nostru din scenele Copernicus
  Sentinel-2 L2A de vară (iunie–august) ale anului ales. Datele sunt gratuite și libere și pentru uz
  comercial, cu atribuirea „Contains modified Copernicus Sentinel data <an>”.
  - **Sursa:** COG-urile din bucket-ul public AWS `sentinel-cogs` (AWS Registry of Open Data). Nu
    cer cont și nu sunt „requester pays”. Se găsesc prin catalogul STAC public Element 84 Earth
    Search și se citesc pe bucăți, prin HTTP range.
  - **Mozaicul:** pentru fiecare tile z14 se iau scenele cu cei mai puțini nori (`--max-cloud`,
    implicit 30%). Banda SCL scoate norii, umbrele norilor și pixelii saturați, iar fiecare pixel
    primește mediana eșantioanelor curate, în culori naturale (banda `visual`). Zoom-urile 5–13
    se fac din z14.
  - **Lucrul pe bucăți:** se poate rula pe zone (`--bbox vest,sud,est,nord`), iar munca se salvează
    în `data/tiles/sentinel2-work/<an>/`. O rulare oprită continuă de unde a rămas, iar
    `satellite.pmtiles` se scrie din tot ce s-a făcut până atunci. `--fresh` reia anul de la zero.
  - **Durata și mărimea:** dreptunghiul României are ~175 000 de tile-uri z14 (~234 000 cu
    zoom-urile 5–13).
    - Un tile durează ~2,2–2,5 s; zonele z10 merg în paralel (`--workers`, implicit min(8, core-uri)).
    - Bucegi (`--bbox 25.33,45.30,25.62,45.53`, 224 de tile-uri z14) a durat ~10 minute pe un singur
      proces și a dat 3,3 MB.
    - Toată țara: ordinul a **15–25 de ore** cu 8 procese, depinde de rețea. Fișierul are ~**2,5 GB**,
      cam 10 KB pe tile, iar munca salvată ocupă tot cam atât.
  - **Atribuirea:** anul mozaicului se scrie în metadatele fișierului, iar Martin le trimite în
    TileJSON. Harta afișează atribuirea de acolo cât timp stratul e activ.
- `satellite` cu `--source eox` e copia unică a stratului EOX Sentinel-2 cloudless **2016** (#643).
  Doar anul 2016 are licența CC BY 4.0; straturile EOX din 2018 încoace sunt CC BY-NC-SA
  (necomerciale) și nu se folosesc. Comanda refuză fără `--confirm-license`, pentru că licența
  trebuie confirmată întâi cu EOX (Human-todo #667). Cu mozaicul propriu, copia EOX nu mai e
  necesară.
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

- Vremea are secțiunea ei, „Vremea (prognoza ECMWF)”, mai jos: nu trece prin Martin.
- Un fișier se scrie mai întâi ca `<nume>.pmtiles.partial` și se redenumește abia la final. Un
  `.partial` rămas după o oprire se poate șterge.
- Licențe: datele OSM sunt © contribuitorii OpenStreetMap (ODbL), iar DEM-ul e Copernicus. Atribuirea
  o trimite API-ul (`attribution` din map config) și o afișează clienții.

## Cloudflare R2

- Bucket: `montaro-tiles`. Fișierele stau în rădăcina lui, cu numele sursei: `basemap.pmtiles`,
  `trails.pmtiles` etc.
- Accesul public e pornit prin domeniul `r2.dev` al bucket-ului. Adresa lui e
  `MONTARO_TILES_BASE_URL` (o găsești în Cloudflare → R2 → `montaro-tiles` → Settings). Straturile
  din rădăcină le citește doar Martin. Excepția sunt fișierele de vreme din `weather/`, pe care
  browserul le citește direct, deci bucket-ul are nevoie de o regulă CORS (vezi „Vremea”).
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

## Vremea (prognoza ECMWF)

Straturile de vreme vin din prognoza deschisă ECMWF (modelul IFS, grilă de 0,25°, cam 25 km),
licență **CC BY 4.0** plus termenii de utilizare ECMWF, cu uz comercial permis și atribuire
obligatorie (https://www.ecmwf.int/en/forecasts/datasets/open-data). Nu e nevoie de cont sau cheie.

- **Comanda:** `montaro-pipelines tiles weather` (`--force` refă o rulare deja publicată). Caută
  ultima rulare ECMWF completă (00, 06, 12 sau 18 UTC) și citește pe bucăți (HTTP range, după
  fișierele `.index`) doar temperatura la 2 m, vântul la 10 m, precipitațiile și nebulozitatea, la
  +0, +3, …, +48 de ore. Se descarcă doar câmpurile acestea (≈ 0,3–0,6 MB fiecare, 85 de câmpuri),
  nu fișierele globale întregi.
- **Decodarea GRIB2** se face în `tiles/grib.py`, fără bibliotecă nouă: ECMWF împachetează câmpurile
  cu CCSDS/AEC, pe care GDAL-ul din rasterio nu îl citește. Dacă ECMWF schimbă grila sau
  împachetarea, comanda se oprește cu o eroare clară.
- **Rezultatul:** în `data/tiles/weather/`, câte un PMTiles pe strat și oră,
  `weather-<strat>-<rulare>-<ora>.pmtiles` (de exemplu `weather-temp-2026120906-012.pmtiles`), cu
  straturile `temp` (°C), `wind` (km/h), `precip` (mm în cele 3 ore de dinainte, fără +0) și
  `clouds` (%). Tile-urile sunt PNG RGBA, zoom 5–8, cu o paletă fixă. Lângă ele stă
  `weather-index.json`, cu rularea, orele, numele fișierelor, unitățile, legenda culorilor și
  atribuirea.
- **Urcarea:** cu S3 configurat (`S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET_TILES`),
  fișierele urcă în `montaro-tiles/weather/`, iar indexul urcă ultimul, ca să nu arate niciodată
  spre un fișier lipsă. Apoi se șterg din `weather/` fișierele rulărilor mai vechi decât rularea
  anterioară (rămân doar rularea nouă și cea dinainte). La fel și local.
- **Cât de des:** ECMWF publică o rulare nouă de 4 ori pe zi, la câteva ore după ora rulării.
  Recomandat: cron la 3 ore, de exemplu `30 */3 * * *`. Dacă ultima rulare e deja publicată,
  comanda se oprește după câteva cereri mici. O rulare nouă durează circa 4–5 minute.
- **Cât spațiu:** circa 80 MB pe rulare (67 de fișiere, ~1,2 MB fiecare). Cu două rulări păstrate,
  ~160 MB în R2. Traficul de la ECMWF e de circa 40 MB pe rulare.
- **Cum ajunge la hartă:** nu prin Martin, pentru că numele fișierelor se schimbă la fiecare rulare.
  API-ul citește indexul de la `MONTARO_MAPCONFIG_WEATHER_INDEX_URL` (adresa publică a
  `weather/weather-index.json`), îl ține 2 minute în Redis și întoarce în `GET /api/v1/map/config`,
  la `weather`, orele încă valabile, cu adresa fiecărui fișier PMTiles. Clienții citesc fișierele
  direct, prin HTTP range (protocolul `pmtiles://` din MapLibre). Fără variabilă sau fără index,
  `weather.hours` e o listă goală și clienții ascund straturile.
- **CORS pe bucket:** fiindcă browserul citește direct din R2, bucket-ul are nevoie de o regulă
  CORS: `GET` și `HEAD` de la originea web-ului, antetul `Range` permis, iar `ETag` și
  `Content-Range` expuse. Domeniul `r2.dev` are limite de trafic; pentru producție e mai bun un
  domeniu propriu pe bucket.
- **Atribuirea:** `weather.attribution` din `map/config` („Based on data and products of the
  European Centre for Medium-Range Weather Forecasts (ECMWF), CC BY 4.0; adapted”), cu link la
  pagina ECMWF. Clienții o afișează cât timp un strat de vreme e activ.
- **Precizie:** e o prognoză generală pe zone de ~25 km. Pe creste poate diferi mult de realitate,
  deci nu se prezintă ca valoare exactă pe un traseu. Vremea pe puncte rămâne pe pagina traseului.

## Zăpada (Copernicus HR-S&I)

Stratul „Zăpadă” arată acoperirea cu zăpadă estimată din imagini satelit, din produsul Copernicus
Land Monitoring Service „High Resolution Snow & Ice Monitoring” (fractional snow cover, 20 m, din
Sentinel-2). Datele sunt gratuite, cu atribuire obligatorie (textul e în `ATTRIBUTION` din
`pipelines/montaro_pipelines/snow/build.py` și se arată pe hartă). **Sursa cere un cont CDSE**
(Copernicus Data Space Ecosystem); fără cont, comanda se oprește cu o eroare clară, nu publică nimic.

- **Comanda:** `montaro-pipelines snow update` (`--force` refă o dată deja publicată; `--min-elevation`
  schimbă altitudinea de la care se desenează, implicit 600 m; `--no-dem` renunță la decuparea la
  munți). Caută în catalogul STAC CDSE produsele ultimelor 10 zile pentru România, grupate pe zile,
  și ia cea mai nouă zi cu cel puțin 15% teren senin (ia cel mult 5 zile; altfel iese cu cod 2).
  Dacă ziua cea mai nouă e deja publicată, se oprește fără descărcare.
- **Configurare (variabile de mediu, niciodată în repo):**
  - `CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET`: clientul OAuth al contului CDSE (descărcările);
  - `MONTARO_SNOW_COLLECTION`: id-ul colecției STAC a produsului de acoperire cu zăpadă (se
    verifică în catalogul CDSE; nu are valoare implicită);
  - opționale: `MONTARO_SNOW_STAC_URL` (implicit catalogul STAC CDSE) și `MONTARO_SNOW_ASSET`
    (numele asset-ului GeoTIFF, implicit `FSC`; dacă lipsește, se ia singurul GeoTIFF al produsului).
  - Fără cele trei obligatorii comanda iese cu cod 4 și spune care lipsesc.
- **Ce se citește din produs:** un GeoTIFF `uint8`, valorile 0–100 sunt procentul de zăpadă din pixel;
  orice altă valoare (nori, umbra norilor, fără date) înseamnă „necunoscut”. Un produs cu alt tip
  de date oprește comanda cu o eroare, nu se ghicește.
- **Rezultatul:** în `data/tiles/snow/`, un PMTiles `snow-<AAAALLZZ>.pmtiles` (PNG RGBA, zoom 8–12) și
  `snow-index.json`, cu data imaginii, produsele, legenda, atribuirea și partea de teren senin.
  - Zăpadă (peste 10%): scară albastră, cu atât mai închisă cu cât e mai multă zăpadă.
  - Fără zăpadă: transparent.
  - Necunoscut (nori, umbra norilor, fără imagine): gri **hașurat**, ca informația să nu depindă doar
    de culoare. Nu se interpolează peste nori și nu se umplu golurile; un pixel de hartă e „cunoscut”
    doar dacă cel puțin jumătate din el are un eșantion valid.
  - Se desenează doar la munți: pixelii cu altitudinea maximă sub prag (Copernicus DEM, `dem download`)
    rămân goi. Zona de munte fără imagine bună apare „necunoscut”, nu goală.
- **Urcarea:** cu S3 configurat (aceleași variabile ca la vreme), fișierul urcă în `montaro-tiles/snow/`,
  iar indexul urcă ultimul. Rămân ziua nouă și cea dinainte; restul se șterg (și local).
- **Cât de des:** zilnic, la 06:30 ora României, din `infra/scheduler/crontab`. Imaginile apar la
  câteva zile după trecerea satelitului, deci data afișată e de obicei cu câteva zile în urmă; panoul
  spune vârsta imaginii și avertizează de la 4 zile.
- **Cum ajunge la hartă:** nu prin Martin și nu prin API: web-ul citește indexul de la
  `NEXT_PUBLIC_MONTARO_SNOW_INDEX_URL` (adresa publică a `snow/snow-index.json`), iar fișierul PMTiles
  din același folder, direct din R2, prin HTTP range. Fără variabilă sau fără index, panoul scrie că
  harta zăpezii nu e disponibilă și nu desenează nimic. Bucket-ul are nevoie de aceeași regulă CORS
  ca pentru vreme, iar originea lui trebuie permisă în `connect-src` din CSP-ul web-ului.
- **Cum se citește:** e o estimare din satelit, nu o garanție. Nu spune dacă un traseu e sigur și nu
  înlocuiește rapoartele sau buletinele oficiale.
- **Mărime:** zeci de MB pe zi la toți munții; se verifică la prima rulare reală.

## API și web

| Unde | Variabilă | Rol |
| --- | --- | --- |
| API (Render) | `MONTARO_MAPCONFIG_TILES_PUBLIC_URL` | adresa publică a lui Martin, trimisă clienților |
| API (Render) | `MONTARO_MAPCONFIG_MARTIN_INTERNAL_URL` | adresa de unde API-ul citește catalogul lui Martin |
| API (Render) | `MONTARO_MAPCONFIG_WEATHER_INDEX_URL` | adresa publică a `weather/weather-index.json`; goală = fără vreme |
| Web | `NEXT_PUBLIC_MONTARO_SNOW_INDEX_URL` | adresa publică a `snow/snow-index.json`; goală = fără strat de zăpadă |
| Web local | `NEXT_PUBLIC_TILES_URL` | Martin local (`http://localhost:3001`, din `.env.example`) |
| Web | `MONTARO_TILES_BASE_URL` | originea lui Martin permisă în CSP; local, implicit `http://localhost:3001` |

- `GET /api/v1/map/config` întoarce `sources` (adresa fiecărui strat sau `null`), `sprite`, `glyphs`,
  `attribution`, `max_bounds` și `weather` (rularea ECMWF, legendele, atribuirea și orele de
  prognoză cu adresele lor; lista e goală fără date). Web-ul și mobilul iau de aici tot, deci la un strat nou nu se
  schimbă nimic în clienți dacă stilul îl cunoaște deja.
- Stilul hărții (straturi, culori, iconițe) e în `packages/map-style` și îl folosesc atât web-ul, cât
  și mobilul.
- Valorile reale ale variabilelor stau doar în panourile Render și Vercel. Modelul local e
  `.env.example`.

## Rutarea locală (planificatorul)

Planificatorul calculează rutele prin GraphHopper. Local îl rulezi direct cu Java (17 sau mai nou),
fără Docker. Datele rutării: © OpenStreetMap contributors (ODbL), relief Copernicus DEM.

- **Configurarea:** `infra/graphhopper/config.local.yml`, cu căi relative la rădăcina repo-ului.
  Serverul ascultă pe `http://127.0.0.1:8989`.
- **Programul:** `graphhopper-web-11.0.jar` de pe
  <https://github.com/graphhopper/graphhopper/releases/download/11.0/graphhopper-web-11.0.jar>,
  pus în `data/tools/graphhopper/`. Versiunea trebuie să fie aceeași cu a grafului.
- **Graful gata construit:** arhiva `graph-cache` (~460 MB, ~700 MB dezarhivată) se urcă în bucket-ul
  de media, la `dev/graphhopper/graphhopper-graph-<data>.zip`. Cine n-are acces la R2 primește de la
  Teo un link de descărcare temporar. Arhiva se dezarhivează în `data/graphhopper/`, ca să rezulte
  `data/graphhopper/graph-cache/`. Serverul are nevoie doar de acest folder, nu de extrasul OSM sau
  de relief.
- **Construirea grafului de la zero** (în loc de arhivă): extrasul OSM în
  `data/graphhopper/romania.osm.pbf`, relieful exportat ca HGT în `data/graphhopper/elevation/`, apoi
  `java -Xmx3g -jar data/tools/graphhopper/graphhopper-web-11.0.jar import infra/graphhopper/config.local.yml`
  (zeci de minute, ~3 GB memorie).
- **Pornirea**, din rădăcina repo-ului:
  `java -Xmx3g -jar data/tools/graphhopper/graphhopper-web-11.0.jar server infra/graphhopper/config.local.yml`.
  Prima pornire durează 1–2 minute. E gata când `http://127.0.0.1:8989/health` răspunde `OK`.
- **API-ul:** `MONTARO_ROUTING_GH_URL=http://127.0.0.1:8989` în mediul API-ului. Fără variabilă,
  planificatorul spune că rutarea nu e disponibilă (`503`), nu arată o rută falsă.
- **Când se reface:** graful se reconstruiește (și arhiva se reurcă) după un extras OSM nou.

## S3 local (MinIO) și alte bucket-uri

- `.env.example` definește un S3 local (MinIO, `http://localhost:9000`) cu bucket-urile
  `montaro-data`, `montaro-media`, `montaro-tiles` și `montaro-exports`. Cheile de acolo sunt doar
  pentru dezvoltare locală și nu funcționează nicăieri altundeva.
- În producție, media, exporturile și backup-urile folosesc tot un S3 compatibil. Setup-ul backup-ului
  e în `docs/operare/backup.md` și `infra/backup/` (cu `backup.env.example`).

## Ce e încă de făcut

- `terrain`, `slope` și `contours` sunt în `infra/render/martin.yaml`, toate complete în R2. Generarea
  completă a curbelor a durat ~3 h 54 min cu 10 procese. La o regenerare, fișierul nou se urcă peste
  cel vechi (același nume), fără altă schimbare în Martin.
- Variabilele de pe Render și verificarea finală sunt în issue-ul Human-todo #435.
- Regula de cache Cloudflare pentru tile-uri e în Human-todo #498.
- Vremea: cron-ul, regula CORS pe `montaro-tiles` și `MONTARO_MAPCONFIG_WEATHER_INDEX_URL` sunt în
  Human-todo #674.
- Zăpada: contul CDSE, colecția, prima rulare, urcarea în R2, cron-ul și variabila web sunt în
  Human-todo (vezi „Zăpada”).

# Poze din surse libere

Importul aduce poze cu licență liberă și coordonate reale pentru trasee, locuri și zone (#747). Rularea pe toată România și urcarea în R2 sunt în #748. Setup-ul pentru S3 local e în [harti-si-tile-uri.md](harti-si-tile-uri.md).

## Comanda

```bash
montaro-pipelines photos import [--source commons|flickr|openverse|mapillary] [--area <nume>] [--dry-run]
```

- `--source` se poate repeta; implicit rulează toate sursele care se pot folosi.
- `--area` limitează la o arie protejată sau la un masiv, după nume (de exemplu `Bucegi`): zona, traseele care o ating și locurile din ea.
  Masivele vin din importul OSM (pasul 60, #849): conturul propriu când OSM îl are (azi doar Perșani, cu numele „Persányi-hegység”), altfel situl Natura 2000 care acoperă masivul și îi poartă numele (`N2000_MASSIFS` în `osm/areas.py`, de exemplu `Bucegi`, `Piatra Craiului`, `Munții Făgăraș`, `Parâng`). Granița unui astfel de masiv e a sitului protejat, nu a masivului geografic.
- `--dry-run` caută în surse, dar nu descarcă nicio poză și nu scrie în bază sau în bucket. Tipărește raportul de acoperire: câte trasee, locuri (pe categorii OSM) și zone ar primi cel puțin o poză și câte.
- Fără `--dry-run`, comanda are nevoie de `MONGODB_URL` și `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET_MEDIA` (S3 local în dezvoltare). Fără ele se oprește cu un mesaj.

## Surse și chei

Doar API-uri oficiale, cu limitele lor de cereri (comanda își ține singură pauza dintre cereri). Cheile se citesc din mediu, nu stau în repo.

| Sursă | Cheie | Ce aduce |
| --- | --- | --- |
| `commons` (Wikimedia Commons API) | nu cere | coordonatele aparatului și, când există, ale subiectului |
| `flickr` (Flickr API, filtru de licență) | `FLICKR_API_KEY` | doar CC BY, CC BY-SA, CC0, domeniu public; doar locație de nivel stradă sau mai bun |
| `mapillary` (Mapillary API) | `MAPILLARY_ACCESS_TOKEN` | imagini la nivelul străzii (CC BY-SA 4.0), cu direcția aparatului |
| `openverse` | nu are | API-ul Openverse nu poate căuta după coordonate și înregistrările lui nu au coordonate, deci nimic nu poate fi legat de un traseu. Sursa e sărită cu mesaj; pozele lui de pe Commons și Flickr vin prin acele două surse |

Fără cheie, sursa respectivă e sărită cu un mesaj clar. Dacă nicio sursă nu poate rula, comanda iese cu eroare.

## Ce se păstrează

- Licențe permise: CC0, domeniu public (PDM), CC BY, CC BY-SA. Fără NC, ND sau licență neclară.
- Poza trebuie să aibă cel puțin 1024 px pe latura mare. La CC BY și CC BY-SA trebuie să existe autorul.
- Poza trece prin aceeași procesare ca pozele utilizatorilor (`modules/photos/processing.py`): trei variante WebP, fără metadate. Originalul nu se păstrează.
- Cheie unică pe sursă și ID (`import_key`, de exemplu `commons:12345`) și ID de poză derivat din ea: rularea repetată nu dublează nimic și poate fi reluată.

## Legarea de trasee, locuri și zone

Căutarea în API-uri se face în cercuri; legătura se decide apoi din coordonatele reale ale pozei (subiectul, dacă se știe, altfel aparatul), cu MongoDB:

- **Trasee:** cel mult 300 m de linie (`$geoNear` pe `geom`). Cercurile de căutare sunt pe linie, la 2 km unul de altul, cu raza de 1,1 km.
- **Locuri:** în raza categoriei: vârf 1000 m, lac 600, șa 500, belvedere 500, cascadă 400, cabană 400, refugiu (`wilderness_hut`) 400, adăpost (`shelter`) 300, peșteră 300.
- **Zone** (arii protejate și masive): poza e în interiorul conturului (`$geoIntersects`).
- O poză fără nicio potrivire se ignoră; nu se ghicește nicio legătură.

Poza are un singur țel principal (`target_type`, `target_id`): cel mai apropiat traseu, altfel cel mai apropiat loc, altfel o zonă. Toate legăturile, cu distanța, stau în `links` și poza apare la oricare dintre ele în `GET /api/v1/photos`.

## Ce se salvează pe poză

`source: "import"`, `import_key`, `credit` (furnizor, ID și URL în sursă, autor, link autor, licență, link licență), `location` (aparatul, GeoJSON, index `2dsphere`), `subject_location` (subiectul, când sursa îl dă), `heading` (direcția, când sursa o dă; acum doar Mapillary), `taken_at` (data din sursă, fără fus orar, păstrată ca atare), `links`.

Creditul nu se afișează pe ecran: API-ul îl dă în câmpul `credit`, iar interfața îl pune după un mic „i” din colțul pozei.

## Moderare

Pozele importate intră ca `pending_review`, în coada de moderare existentă. Un editor:

- aprobă în masă după traseu, loc sau zonă: `POST /api/v1/photos/imported/approve` cu `{"target_type": "trail" | "poi" | "area", "target_id": "..."}` (rol `editor` sau `admin`);
- ascunde o poză nepotrivită prin coada de moderare (`hide`).

## Curățenie

Commons întoarce multe poze fără legătură cu muntele: poze din spațiu, muzee, interioare, evenimente, străzi din orașe. Pe 12 decembrie 2026, din ~17.000 de poze importate au rămas vizibile ~3.300.

**Reguli pe titlu.** Importul nu descarcă pozele al căror titlu de pe Commons se potrivește cu o regulă din `importer.py` (`TITLE_RULES`): spațiu (`ISS…`, „View of Earth”), muzee, interioare (în afară de cetăți și ziduri), evenimente (festivaluri, concerte, mitinguri, raliuri), primării și palate, orașe de șes (Cluj, Oradea, Arad, Galați, Giurgiu, Alba Iulia, Deva, Constanța și altele). Raportul le numără la `title:<regulă>`.

**Verificare vizuală.** Regulile nu prind tot, așa că pozele noi se verifică vizual înainte de aprobare, pe planșe de câte 25. Grupele sunt doar trei: „scot”, „la limită” și „păstrez”. Rămân doar pozele clar de munte sau natură (vârfuri, creste, văi, lacuri, păduri, poteci, cabane în peisaj); „la limită” se scot și ele.

**Ce se întâmplă cu pozele scoase.**

- În bază rămân cu `status: rejected` și `rejected_reason` care începe cu `curatenie:` (de exemplu `curatenie:vizual`). Rândurile nu se șterg: sunt lista de refuz a importului, care sare peste orice `import_key` existent.
- Fișierele lor (original, mediu, miniatură) se șterg din R2, din bucket-ul de media.
- Rândurile se pot șterge abia când nu mai facem importuri din Commons.

**Reluare și rulări lungi.**

- `MONTARO_PHOTO_RESUME_FILE=data/photos-resume.txt`: fiecare căutare terminată se scrie în fișier, iar o repornire sare peste ele. `data/` e în `.gitignore`.
- `MONTARO_PHOTO_SKIP_FIRST=N` sare primele N căutări, pentru rulări pornite înainte de fișier.
- Lista de trasee, locuri și zone se citește complet la început: Atlas închide un cursor ținut deschis ore întregi.
- Urcarea în R2 se reîncearcă de 5 ori, cu pauze de la 5 secunde la 2 minute, înainte ca importul să se oprească.

## Limite cunoscute

- Commons nu dă direcția fotografiei prin API: `heading` rămâne gol, nu se inventează.
- La căutările care ating limita API-ului (500 la Commons, 1000 la Flickr, 2000 la Mapillary) comanda scrie o atenționare; în zonele foarte aglomerate pot lipsi poze.
- O zonă foarte mare e căutată cu cel mult 500 de cercuri; comanda o spune.
- Rularea nu scrie în `import_runs` (tipurile de rulare sunt în `core`, în afara acestui task).

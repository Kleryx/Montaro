# Staging și producție

Configurația pentru serverele Montaro: Docker Compose + Caddy (TLS automat). Fișiere:
`docker-compose.prod.yml`, `env.example`, `martin.yaml` și `../caddy/Caddyfile`.

## Dimensiuni de server

| Mediu | Server |
| --- | --- |
| Staging | 4 vCPU, 8 GB RAM |
| Producție | 8 vCPU dedicate, 32 GB RAM |

## Firewall

- Deschise din exterior: doar `80/tcp` și `443/tcp` (și `443/udp` pentru HTTP/3).
- SSH (`22/tcp`) doar de la adresele IP ale echipei, cu chei, fără parolă.
- Nimic altceva nu e publicat: MongoDB, Redis, API-ul, Martin și GraphHopper rămân în rețeaua Docker.
- `/metrics` (și `/_/*` de la Martin) e blocat de Caddy; metricile se citesc doar din rețeaua internă.

## Pornirea unui mediu nou

1. Pregătește serverul (Ubuntu LTS) cu Docker Engine și pluginul Compose. Aplică firewall-ul de mai sus.
2. Creează DNS: înregistrări `A`/`AAAA` către server pentru `WEB_DOMAIN`, `API_DOMAIN` și `TILES_DOMAIN`.
3. Creează bucket-urile în Cloudflare R2 (date, media, tile-uri, exporturi) și o cheie API cu acces doar la ele.
4. Clonează repo-ul pe server și intră în `infra/prod`.
5. `cp env.example .env`, apoi completează valorile goale (parole MongoDB și Redis generate lung și aleatoriu,
   cheile R2, SMTP, `ACME_EMAIL`) și domeniile. Setează `MONTARO_IMAGE_TAG` la un tag fix. Nu pune `.env` în git.
6. Creează directoarele de date: `mkdir -p $MONTARO_DATA_DIR/{tiles,sprites,fonts,graphhopper}`. Copiază acolo
   fișierele PMTiles generate de pipeline-uri, `packages/map-style/sprites` și `packages/map-style/fonts`,
   plus datele GraphHopper.
7. Autentifică-te la GHCR: `docker login ghcr.io`.
8. Verifică: `docker compose -f docker-compose.prod.yml config -q`.
9. Pornește: `docker compose -f docker-compose.prod.yml up -d`. Caddy obține certificatele la prima cerere.
10. Verifică: `https://<API_DOMAIN>/api/v1/health` răspunde `200`, iar `https://<API_DOMAIN>/metrics` dă `404`.
11. Pipeline-urile: `docker compose -f docker-compose.prod.yml --profile pipelines run --rm pipelines <comandă>`.

## Actualizare

Schimbă `MONTARO_IMAGE_TAG` în `.env`, apoi `docker compose -f docker-compose.prod.yml pull` și `up -d`.
Volumele (`db-data`, `redis-data`, `caddy-data`) se păstrează între actualizări.

## Vremea (Open-Meteo găzduit de noi)

MET Norway (gratuit, uz comercial permis) e sursa principală de vreme. Pentru România nu are rafalele,
șansele de ploaie și limita de îngheț, așa că API-ul le completează dintr-un Open-Meteo rulat de noi
(`MONTARO_WEATHER_FILL_FROM=open_meteo`). API-ul public Open-Meteo e doar pentru uz necomercial și
nu se folosește în producție (ADR 0003).

Servicii (în `docker-compose.prod.yml`):

- `open-meteo`: serverul de prognoză, imaginea oficială `ghcr.io/open-meteo/open-meteo` cu versiune fixă
  (acum `1.8.0`, niciodată `latest`). Nu are `ports` și nu e publicat de Caddy: îl apelează doar API-ul,
  la `http://open-meteo:8080`. Datele stau în volumul permanent `open-meteo-data` (`/app/data`).
- `open-meteo-sync-ecmwf` și `open-meteo-sync-icon-eu`: sincronizarea datelor, câte un proces pe model,
  cu `sync <model> <variabile> --past-days 3 --repeat-interval 5` (verifică la 5 minute dacă a apărut o
  rulare nouă). Rulează ca servicii separate, nu din `infra/scheduler/crontab`: programatorul folosește
  imaginea pipelines, care nu conține Open-Meteo.

Modele (doar cele necesare; ICON-D2 nu e inclus, se poate adăuga ca încă un serviciu `sync`):

| Model | Rol | Variabile sincronizate (implicit) |
| --- | --- | --- |
| `ecmwf_ifs025` (ECMWF IFS, global, 0,25°) | acoperire globală, orizont lung | `temperature_2m`, `relative_humidity_2m`, `precipitation`, `wind_u_component_10m`, `wind_v_component_10m`, `wind_gusts_10m`, `cloud_cover`, `cape` |
| `dwd_icon_eu` (DWD ICON-EU, Europa) | rezoluție mare pe Europa | `temperature_2m`, `relative_humidity_2m`, `precipitation`, `wind_u_component_10m`, `wind_v_component_10m`, `wind_gusts_10m`, `weather_code`, `cloud_cover`, `cape`, `snow_depth`, `freezing_level_height`, `shortwave_radiation`, `direct_radiation` |

Acestea acoperă ce cere API-ul (`OPEN_METEO_HOURLY` și `OPEN_METEO_DAILY` din
`apps/api/montaro_api/modules/weather/providers.py`): temperatura și temperatura resimțită (Open-Meteo o
calculează din temperatură, umiditate, vânt și radiație), precipitațiile, vântul (din componentele u/v) și
rafalele, codul meteo, CAPE, stratul de zăpadă și limita de îngheț. Ce nu are un model rămâne gol în
răspuns, iar aplicația arată „necunoscut”: șansele de ploaie nu sunt sincronizate implicit pentru că nu
sunt confirmate pentru aceste modele. Listele se pot schimba din `.env` cu `OPEN_METEO_ECMWF_VARIABLES` și
`OPEN_METEO_ICON_EU_VARIABLES`; un nume de variabilă nesuportat apare ca eroare în jurnalul serviciului
de sincronizare.

Variabile în `.env` (fără chei): `MONTARO_WEATHER_PROVIDER=met_norway`, `MONTARO_WEATHER_FILL_FROM=open_meteo`,
`MONTARO_WEATHER_OPEN_METEO_URL=http://open-meteo:8080`, `MONTARO_WEATHER_MET_CONTACT` (obligatoriu la MET
Norway). Vezi `env.example`.

Atribuire: pagina de traseu arată „Open-Meteo” plus sursele datelor, ECMWF (CC BY 4.0) și DWD, cum cer
licențele. Textul vine din `providers.py` și nu se scoate.

Spațiu pe disc: nu e măsurat încă, pentru că măsurarea cere serverul. După prima sincronizare completă
rulează `docker compose -f docker-compose.prod.yml exec open-meteo du -sh /app/data` și trece valoarea
aici (dimensionează discul cu o rezervă, datele se rotesc, deci nu cresc la nesfârșit).

Verificare:

1. `docker compose -f docker-compose.prod.yml ps open-meteo open-meteo-sync-ecmwf open-meteo-sync-icon-eu`:
   toate rulează.
2. `docker compose -f docker-compose.prod.yml logs --tail 50 open-meteo-sync-ecmwf open-meteo-sync-icon-eu`:
   descărcări fără erori.
3. Din rețeaua internă, cu un punct din România:
   `docker compose -f docker-compose.prod.yml exec api python -c "import urllib.request as u; print(u.urlopen('http://open-meteo:8080/v1/forecast?latitude=45.6&longitude=25.6&hourly=temperature_2m,wind_gusts_10m&forecast_days=1').read()[:300])"`.
4. Din exterior `open-meteo` nu răspunde (nu are port publicat).
5. Pagina unui traseu arată rafale și atribuirea Open-Meteo, ECMWF și DWD.

Actualizarea imaginii: schimbă tag-ul `ghcr.io/open-meteo/open-meteo:<versiune>` în `x-open-meteo` din
`docker-compose.prod.yml` (verifică notele de versiune Open-Meteo), apoi `docker compose -f
docker-compose.prod.yml pull open-meteo open-meteo-sync-ecmwf open-meteo-sync-icon-eu` și `up -d`.
Volumul `open-meteo-data` se păstrează.

## Copii de siguranță

Volumul `db-data` conține baza MongoDB: fă copii periodice cu `mongodump` și păstrează-le în afara serverului.

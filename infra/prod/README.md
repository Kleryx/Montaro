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

## Copii de siguranță

Volumul `db-data` conține baza MongoDB: fă copii periodice cu `mongodump` și păstrează-le în afara serverului.

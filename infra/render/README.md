# Martin pe Render

Soluție temporară, până la un server propriu (atunci se folosește `infra/prod/`). Martin rulează ca
serviciu separat pe Render, iar fișierele PMTiles stau în Cloudflare R2; Martin le citește prin URL,
deci serviciul nu are nevoie de disc. Imaginea: `infra/docker/martin.Dockerfile`; configurarea:
`martin.yaml` din acest folder.

## 1. Cloudflare R2

1. Creează un bucket pentru tile-uri, de exemplu `montaro-tiles`.
2. Activează accesul public la bucket (domeniul `r2.dev` sau un domeniu propriu) și notează adresa,
   de exemplu `https://pub-xxxx.r2.dev`. Aceasta e `MONTARO_TILES_BASE_URL`.
3. Urcă `data/tiles/basemap.pmtiles` (generat de `montaro-pipelines tiles basemap`) în rădăcina
   bucket-ului, cu numele `basemap.pmtiles`.
4. Verifică: `curl -sI -H "Range: bytes=0-15" https://pub-xxxx.r2.dev/basemap.pmtiles` răspunde `206`.

Fișierul nu trebuie să fie accesibil direct din browser: doar Martin îl citește, deci nu e nevoie
de CORS pe bucket.

## 2. Serviciul pe Render

New → Web Service → repository-ul `Kleryx/Montaro`, apoi:

| Câmp | Valoare |
| --- | --- |
| Language | Docker |
| Branch | `main` |
| Root Directory | gol (rădăcina repo-ului) |
| Dockerfile Path | `infra/docker/martin.Dockerfile` |
| Docker Build Context Directory | `.` |
| Health Check Path | `/health` |

Variabile de mediu:

| Variabilă | Exemplu |
| --- | --- |
| `MONTARO_TILES_BASE_URL` | `https://pub-xxxx.r2.dev` (fără `/` la final) |
| `MONTARO_WEB_ORIGIN` | `https://montaro.vercel.app` (originea exactă a web-ului, fără `/` la final) |
| `PORT` | `3000` (portul pe care ascultă Martin; așa știe Render unde trimite traficul) |

După deploy, verifică:

- `https://<serviciu>.onrender.com/health` răspunde `200`;
- `https://<serviciu>.onrender.com/catalog` conține `basemap`.

## 3. Serviciul API

Pe serviciul API de pe Render adaugă:

| Variabilă | Valoare |
| --- | --- |
| `MONTARO_MAPCONFIG_MARTIN_INTERNAL_URL` | `https://<serviciu>.onrender.com` |
| `MONTARO_MAPCONFIG_TILES_PUBLIC_URL` | `https://<serviciu>.onrender.com` |

Apoi `GET /api/v1/map/config` are `sources.basemap` diferit de `null`, iar harta din Explorează se
încarcă.

## Limite

- Planul gratuit are 512 MB de RAM: imaginea pornește Martin cu un cache de 128 MB.
- Un serviciu gratuit adoarme după o perioadă fără cereri, iar prima cerere după aceea durează mult.
- Un strat nou (`trails`, `terrain` etc.) se adaugă la `pmtiles.sources` în `martin.yaml` după ce
  fișierul lui e urcat în bucket.

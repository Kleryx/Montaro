# Serverul de tile-uri Martin pentru Render (#434): configurarea, sprite-urile și fonturile sunt în
# imagine, iar fișierele PMTiles se citesc din Cloudflare R2 (vezi infra/render/README.md).
# Construiește din rădăcina repo-ului: docker build -f infra/docker/martin.Dockerfile .

FROM ghcr.io/maplibre/martin:2.1.0

COPY infra/render/martin.yaml /config/martin.yaml
COPY packages/map-style/sprites/svg /sprites/svg
COPY packages/map-style/fonts /fonts

EXPOSE 3000
# Cache mic: planul gratuit Render are 512 MB de RAM.
CMD ["--config", "/config/martin.yaml", "--cache-size", "128"]

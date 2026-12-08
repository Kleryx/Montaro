# Imaginea pipeline-urilor și a programatorului (supercronic): rulează `montaro-pipelines`.
# Construiește din rădăcina repo-ului: docker build -f infra/docker/pipelines.Dockerfile .
# Importul NU pornește odată cu containerul: îl pornește crontab-ul sau `run-weekly` la cerere.

FROM python:3.13-slim AS build
RUN pip install --no-cache-dir uv==0.11.32
ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    UV_PYTHON_DOWNLOADS=never
WORKDIR /build
COPY pyproject.toml uv.lock ./
COPY apps/api/pyproject.toml apps/api/pyproject.toml
COPY pipelines/pyproject.toml pipelines/pyproject.toml
COPY packages/geo-py/pyproject.toml packages/geo-py/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-workspace --package montaro-pipelines
COPY packages/geo-py packages/geo-py
COPY apps/api apps/api
COPY pipelines pipelines
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-editable --package montaro-pipelines

FROM python:3.13-slim AS runtime
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TZ=Europe/Bucharest
# GDAL (rasterio/DEM), bibliotecile de care are nevoie PyOsmium (expat, zlib, bz2), Java 21
# pentru GraphHopper și curl pentru descărcarea supercronic.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        gdal-bin libexpat1 zlib1g libbz2-1.0 openjdk-21-jre-headless ca-certificates curl tzdata \
    && rm -rf /var/lib/apt/lists/*
# supercronic cu versiune fixă; suma SHA1 se dă la build (vezi issue-ul Human-todo din PR-ul #227).
ARG SUPERCRONIC_VERSION=v0.2.33
ARG SUPERCRONIC_SHA1=
RUN test -n "$SUPERCRONIC_SHA1" || { echo "Setează SUPERCRONIC_SHA1 (suma SHA1 a binarului supercronic-linux-amd64 $SUPERCRONIC_VERSION)"; exit 1; } \
    && curl -fsSL -o /usr/local/bin/supercronic \
        "https://github.com/aptible/supercronic/releases/download/${SUPERCRONIC_VERSION}/supercronic-linux-amd64" \
    && echo "${SUPERCRONIC_SHA1}  /usr/local/bin/supercronic" | sha1sum -c - \
    && chmod 0755 /usr/local/bin/supercronic
RUN groupadd --system --gid 10001 montaro \
    && useradd --system --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin montaro
COPY --from=build /opt/venv /opt/venv
COPY infra/scheduler/crontab /etc/montaro/crontab
WORKDIR /app
USER 10001:10001
ENTRYPOINT ["montaro-pipelines"]
CMD ["--help"]

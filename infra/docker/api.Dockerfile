# Imaginea de producție pentru API și worker (aceeași imagine, comenzi diferite).
# Construiește din rădăcina repo-ului: docker build -f infra/docker/api.Dockerfile .

FROM python:3.13-slim AS build
RUN pip install --no-cache-dir uv==0.11.32
ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    UV_PYTHON_DOWNLOADS=never
WORKDIR /build
# Workspace-ul uv cere pyproject-urile tuturor membrilor, deci le copiem întâi (strat cache).
COPY pyproject.toml uv.lock ./
COPY apps/api/pyproject.toml apps/api/pyproject.toml
COPY pipelines/pyproject.toml pipelines/pyproject.toml
COPY packages/geo-py/pyproject.toml packages/geo-py/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-workspace --package montaro-api
COPY packages/geo-py packages/geo-py
COPY apps/api apps/api
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-editable --package montaro-api

FROM python:3.13-slim AS runtime
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
# Pango și fonturile DejaVu (cu ș, ț, ă) pentru jurnalul PDF generat cu WeasyPrint.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
RUN groupadd --system --gid 10001 montaro \
    && useradd --system --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin montaro
COPY --from=build /opt/venv /opt/venv
WORKDIR /app
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=4)"]
# Worker-ul folosește aceeași imagine: arq montaro_api.worker.WorkerSettings
CMD ["uvicorn", "montaro_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--proxy-headers", "--forwarded-allow-ips=*"]

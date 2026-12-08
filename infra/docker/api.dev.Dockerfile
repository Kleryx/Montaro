# Imaginea de dezvoltare pentru API și worker. Codul se montează din repo în /app.
FROM python:3.15-slim

RUN pip install --no-cache-dir uv==0.11.32

ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

WORKDIR /app
EXPOSE 8000
CMD ["uv", "run", "--package", "montaro-api", "uvicorn", "montaro_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

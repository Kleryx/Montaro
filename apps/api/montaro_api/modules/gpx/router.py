"""POST /api/v1/gpx/parse and POST /api/v1/gpx/export. Nothing is stored."""

import re
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import Response
from starlette.datastructures import UploadFile
from starlette.types import Message

from montaro_api.core.errors import AppError
from montaro_api.core.text import normalize
from montaro_api.modules.gpx.schemas import ExportRequest, ParseResult
from montaro_api.modules.gpx.service import build_gpx, invalid_gpx, parse_gpx

MAX_FILE_BYTES = 10 * 1024 * 1024
# Room for the multipart boundaries and headers around the file.
MULTIPART_OVERHEAD = 64 * 1024
MAX_BODY_BYTES = MAX_FILE_BYTES + MULTIPART_OVERHEAD
GPX_MEDIA_TYPE = "application/gpx+xml"

router = APIRouter(prefix="/gpx", tags=["gpx"])

_UPLOAD_SCHEMA = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["file"],
                    "properties": {"file": {"type": "string", "format": "binary"}},
                }
            }
        },
    }
}


def too_large() -> AppError:
    return AppError(
        "file_too_large", 413, "The file is larger than 10 MB.", {"max_bytes": MAX_FILE_BYTES}
    )


async def _read_body(request: Request) -> bytes:
    """The request body, refused as soon as it is larger than allowed: the declared length is
    checked first, then the bytes actually received, so a large upload is never read whole."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
        raise too_large()
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY_BYTES:
            raise too_large()
    return bytes(body)


async def _uploaded_file(request: Request) -> tuple[str, bytes]:
    body = await _read_body(request)
    sent = False

    async def receive() -> Message:
        nonlocal sent
        if sent:
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    try:
        form = await Request(request.scope, receive).form()
    except Exception as exc:  # noqa: BLE001 - a broken multipart body is a client error
        raise AppError(
            "validation_error",
            422,
            "The request is not valid.",
            {"fields": [{"field": "file", "issue": "missing"}]},
        ) from exc
    upload = form.get("file")
    if not isinstance(upload, UploadFile):
        raise AppError(
            "validation_error",
            422,
            "The request is not valid.",
            {"fields": [{"field": "file", "issue": "missing"}]},
        )
    data = await upload.read(MAX_FILE_BYTES + 1)
    await form.close()
    if len(data) > MAX_FILE_BYTES:
        raise too_large()
    return upload.filename or "", data


@router.post("/parse", response_model=ParseResult, openapi_extra=_UPLOAD_SCHEMA)
async def parse(request: Request) -> dict[str, Any]:
    """Reads a `.gpx` file (multipart field `file`, max 10 MB)."""
    filename, data = await _uploaded_file(request)
    if not filename.lower().endswith(".gpx"):
        raise invalid_gpx("extension")
    return parse_gpx(data).as_dict()


def _filename(name: str) -> str:
    slug = re.sub(r"\s+", "-", normalize(name) or "").strip("-")
    return f"{slug or 'traseu'}.gpx"


@router.post(
    "/export",
    response_class=Response,
    responses={200: {"content": {GPX_MEDIA_TYPE: {}}}},
)
async def export(body: ExportRequest) -> Response:
    """A GPX 1.1 file with one track (and the waypoints), crediting OpenStreetMap."""
    xml = build_gpx(
        body.name,
        body.geometry.model_dump(),
        [w.model_dump() for w in body.waypoints],
    )
    return Response(
        content=xml.encode("utf-8"),
        media_type=GPX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{_filename(body.name)}"'},
    )

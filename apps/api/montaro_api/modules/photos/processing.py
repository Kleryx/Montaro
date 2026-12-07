"""Image checks and re-encoding. Everything here is synchronous (run it in a thread).

The real type comes from the file signature, never from the name or the declared type. Variants are
re-encoded from the pixels only, so no metadata (EXIF, GPS, ICC, XMP) survives.
"""

import io
from dataclasses import dataclass

import pillow_heif
from PIL import Image, ImageOps, UnidentifiedImageError

pillow_heif.register_heif_opener()

VARIANTS = {"thumb_400": 400, "medium_1024": 1024, "large_2048": 2048}
HEIC_BRANDS = {b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"mif1", b"msf1"}


class RejectedError(Exception):
    """The file cannot be published; `reason` is stored on the photo."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class Processed:
    variants: dict[str, bytes]
    width: int
    height: int


def sniff(data: bytes) -> str | None:
    """The media type from the file signature: JPEG, PNG, WebP or HEIC, otherwise None."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[4:8] == b"ftyp" and data[8:12] in HEIC_BRANDS:
        return "image/heic"
    return None


def _flatten(image: Image.Image) -> Image.Image:
    """A new image holding only the pixels, in a mode WebP can store."""
    mode = "RGBA" if image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info else "RGB"
    image = image.convert(mode)
    clean = Image.new(mode, image.size)
    clean.paste(image)
    return clean


def process(data: bytes, *, max_bytes: int, max_pixels: int) -> Processed:
    if len(data) > max_bytes:
        raise RejectedError("file_too_large")
    if sniff(data) is None:
        raise RejectedError("unsupported_media_type")
    try:
        with Image.open(io.BytesIO(data)) as opened:
            width, height = opened.size
            if width * height > max_pixels:
                raise RejectedError("image_too_large")
            opened.load()
            upright = ImageOps.exif_transpose(opened)
            clean = _flatten(upright)
    except RejectedError:
        raise
    except Image.DecompressionBombError as exc:
        raise RejectedError("image_too_large") from exc
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise RejectedError("corrupt_image") from exc

    variants: dict[str, bytes] = {}
    for name, side in VARIANTS.items():
        copy = clean.copy()
        copy.thumbnail((side, side), Image.Resampling.LANCZOS)  # never enlarges
        out = io.BytesIO()
        copy.save(out, "WEBP", quality=80)
        variants[name] = out.getvalue()
    return Processed(variants=variants, width=clean.width, height=clean.height)

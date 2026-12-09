"""Minimal GRIB2 reader for ECMWF open data fields, without eccodes.

ECMWF open data packs every field with CCSDS/AEC (data representation template 5.42), which the
GDAL bundled with rasterio cannot read (it lacks libaec). This module reads exactly what the
weather pipeline needs: one GRIB2 message with a regular lat/lon grid (template 3.0), no bitmap,
and simple (5.0) or CCSDS (5.42) packing. The CCSDS decoder follows CCSDS 121.0-B (the algorithm
of libaec): Rice-coded blocks with zero-block, second-extension, split-sample and uncompressed
options, plus the unit-delay predictor ("preprocessing"). Anything else raises `GribError`.
"""

import struct
from dataclasses import dataclass
import numpy as np
from numpy.typing import NDArray

__all__ = ["GribError", "GribField", "aec_decode", "read_message"]

# libaec flags carried in template 5.42.
AEC_DATA_SIGNED = 1
AEC_DATA_PREPROCESS = 8
ROS = 5  # "remainder of segment" marker in the zero-block count
# Second extension: code m → (d0 + d1, d1), for d0 + d1 up to 12 (as in libaec).
SE_TABLE = [(total, second) for total in range(13) for second in range(total + 1)]


class GribError(Exception):
    pass


@dataclass(frozen=True)
class GribField:
    """Values on a regular lat/lon grid, north row first, west column first."""

    values: NDArray[np.float64]  # (rows, cols)
    lat_first: float  # centre of the first row, degrees
    lon_first: float  # centre of the first column, degrees (may be > 180)
    d_lat: float  # positive: rows go south
    d_lon: float  # positive: columns go east


def _sign_magnitude(raw: int, bits: int) -> int:
    sign = 1 << (bits - 1)
    return -(raw & (sign - 1)) if raw & sign else raw


def _u32(data: bytes, offset: int) -> int:
    value: int = struct.unpack_from(">I", data, offset)[0]
    return value


def _s32(data: bytes, offset: int) -> int:
    return _sign_magnitude(_u32(data, offset), 32)


def _sections(message: bytes) -> dict[int, bytes]:
    if message[:4] != b"GRIB" or message[7] != 2:
        raise GribError("nu e un mesaj GRIB2")
    found: dict[int, bytes] = {}
    pos = 16
    while message[pos : pos + 4] != b"7777":
        if pos + 5 > len(message):
            raise GribError("mesaj GRIB2 trunchiat")
        length = _u32(message, pos)
        number = message[pos + 4]
        if number in found:
            raise GribError("mesajul conține mai multe câmpuri; se așteaptă unul singur")
        found[number] = message[pos : pos + length]
        pos += length
    return found


def aec_decode(
    data: bytes, count: int, bits: int, block_size: int, rsi: int, flags: int
) -> NDArray[np.int64]:
    """Decode `count` samples of `bits` bits from a CCSDS 121.0-B (libaec) bit stream."""
    if flags & AEC_DATA_SIGNED:
        raise GribError("CCSDS cu valori cu semn nu e suportat")
    if not 0 < bits <= 32:
        raise GribError(f"număr de biți nesuportat: {bits}")
    preprocess = bool(flags & AEC_DATA_PREPROCESS)
    id_len = 5 if bits > 16 else 4 if bits > 8 else 3
    uncompressed_id = (1 << id_len) - 1
    # A string of '0'/'1' makes unary codes a single str.find and k-bit fields a slice.
    stream = bin(int.from_bytes(b"\x01" + data, "big"))[3:]
    end = len(stream)
    pos = 0
    out = np.zeros(count, dtype=np.int64)  # mapped residuals; reference samples are raw
    is_ref = np.zeros(count, dtype=bool)
    rsi_samples = rsi * block_size
    n = 0

    def need(width: int) -> None:
        if pos + width > end:
            raise GribError("flux CCSDS trunchiat")

    def fundamental() -> int:
        nonlocal pos
        one = stream.find("1", pos)
        if one < 0:
            raise GribError("flux CCSDS trunchiat")
        value = one - pos
        pos = one + 1
        return value

    while n < count:
        ref = 1 if preprocess and n % rsi_samples == 0 else 0
        need(id_len)
        block_id = int(stream[pos : pos + id_len], 2)
        pos += id_len
        if block_id == 0:  # low entropy: zero block or second extension
            need(1 + ref * bits)
            second_extension = stream[pos] == "1"
            pos += 1
            if ref:
                out[n] = int(stream[pos : pos + bits], 2)
                is_ref[n] = True
                pos += bits
                n += 1
            if second_extension:
                i = ref
                while i < block_size and n < count:
                    m = fundamental()
                    if m >= len(SE_TABLE):
                        raise GribError("cod de extensie a doua invalid")
                    pair, second = SE_TABLE[m]
                    if i % 2 == 0:
                        out[n] = pair - second
                        n += 1
                        i += 1
                        if n >= count:
                            break
                    out[n] = second
                    n += 1
                    i += 1
            else:
                zero_blocks = fundamental() + 1
                if zero_blocks == ROS:
                    used = (n % rsi_samples) // block_size
                    zero_blocks = min(rsi - used, 64 - used % 64)
                elif zero_blocks > ROS:
                    zero_blocks -= 1
                n = min(count, n + zero_blocks * block_size - ref)  # `out` is already zero
        elif block_id == uncompressed_id:
            for j in range(block_size):
                if n >= count:
                    break
                need(bits)
                out[n] = int(stream[pos : pos + bits], 2)
                is_ref[n] = bool(ref) and j == 0
                pos += bits
                n += 1
        else:  # split sample with k = id - 1
            k = block_id - 1
            if ref:
                need(bits)
                out[n] = int(stream[pos : pos + bits], 2)
                is_ref[n] = True
                pos += bits
                n += 1
            size = min(block_size - ref, count - n)
            high = [fundamental() for _ in range(size)]
            if k:
                need(k * size)
                for j in range(size):
                    out[n + j] = (high[j] << k) | int(stream[pos : pos + k], 2)
                    pos += k
            else:
                out[n : n + size] = high
            n += size

    if not preprocess:
        return out
    return _unmap(out, is_ref, bits)


def _unmap(mapped: NDArray[np.int64], is_ref: NDArray[np.bool_], bits: int) -> NDArray[np.int64]:
    """Undo the unit-delay predictor and the residual mapping (unsigned samples)."""
    xmax = (1 << bits) - 1
    med = xmax // 2 + 1
    values = np.empty_like(mapped)
    last = 0
    for i, d in enumerate(mapped.tolist()):
        if is_ref[i]:
            last = d
        else:
            mask = xmax if last & med else 0
            if (d >> 1) + (d & 1) <= (mask ^ last):
                last += -((d + 1) >> 1) if d & 1 else d >> 1
            else:
                last = mask ^ d
        values[i] = last
    return values


def _simple_unpack(data: bytes, count: int, bits: int) -> NDArray[np.int64]:
    if bits == 0:
        return np.zeros(count, dtype=np.int64)
    flat = np.unpackbits(np.frombuffer(data, dtype=np.uint8))[: count * bits]
    if flat.size < count * bits:
        raise GribError("date GRIB2 trunchiate")
    weights = 1 << np.arange(bits - 1, -1, -1, dtype=np.int64)
    result: NDArray[np.int64] = flat.reshape(count, bits).astype(np.int64) @ weights
    return result


def read_message(message: bytes) -> GribField:
    """Decode one GRIB2 message (one field) into a `GribField`."""
    sections = _sections(message)
    for number in (3, 5, 6, 7):
        if number not in sections:
            raise GribError(f"lipsește secțiunea {number} din mesajul GRIB2")
    grid, rep, bitmap, body = sections[3], sections[5], sections[6], sections[7]

    if struct.unpack_from(">H", grid, 12)[0] != 0:
        raise GribError("doar grila lat/lon regulată (șablonul 3.0) e suportată")
    cols, rows = _u32(grid, 30), _u32(grid, 34)
    basic_angle, subdivisions = _u32(grid, 38), _u32(grid, 42)
    unit = 1e-6 if basic_angle in (0, 0xFFFFFFFF) else basic_angle / subdivisions
    lat1, lon1 = _s32(grid, 46) * unit, _s32(grid, 50) * unit
    d_lon, d_lat = _u32(grid, 63) * unit, _u32(grid, 67) * unit
    scanning = grid[71]
    if scanning & 0b0010_0000:
        raise GribError("modul de scanare pe coloane nu e suportat")

    if bitmap[5] != 255:
        raise GribError("câmpurile cu bitmap nu sunt suportate")
    count, template = struct.unpack_from(">IH", rep, 5)
    if count != rows * cols:
        raise GribError(f"{count} valori pentru o grilă de {rows}×{cols}")
    reference: float = struct.unpack_from(">f", rep, 11)[0]
    binary_scale = _sign_magnitude(struct.unpack_from(">H", rep, 15)[0], 16)
    decimal_scale = _sign_magnitude(struct.unpack_from(">H", rep, 17)[0], 16)
    bits = rep[19]
    payload = bytes(body[5:])
    if template == 0:
        raw = _simple_unpack(payload, count, bits)
    elif template == 42:
        flags, block_size, rsi = rep[21], rep[22], struct.unpack_from(">H", rep, 23)[0]
        raw = (
            aec_decode(payload, count, bits, block_size, rsi, flags)
            if bits
            else np.zeros(count, dtype=np.int64)
        )
    else:
        raise GribError(f"împachetarea GRIB2 5.{template} nu e suportată")

    values: NDArray[np.float64] = (
        reference + raw.astype(np.float64) * 2.0**binary_scale
    ) / 10.0**decimal_scale
    grid_values = values.reshape(rows, cols)
    if scanning & 0b1000_0000:  # columns go west
        grid_values = grid_values[:, ::-1]
        lon1 -= (cols - 1) * d_lon
    if scanning & 0b0100_0000:  # rows go north
        grid_values = grid_values[::-1, :]
        lat1 += (rows - 1) * d_lat
    if scanning & 0b0001_0000:
        raise GribError("modul de scanare în zigzag nu e suportat")
    return GribField(np.ascontiguousarray(grid_values), lat1, lon1, d_lat, d_lon)

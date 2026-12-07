"""Write a GDAL VRT mosaic as plain XML, without the GDAL command-line tools."""

from collections.abc import Sequence
from pathlib import Path
from xml.etree import ElementTree as ET

import rasterio  # type: ignore[import-untyped]

NODATA_DEFAULT = -32767.0


class VrtError(ValueError):
    pass


def build_vrt(tiles: Sequence[Path], output: Path) -> Path:
    """Mosaic `tiles` (same CRS, pixel size and band type) into `output`; sources are relative."""
    if not tiles:
        raise VrtError("niciun tile pentru VRT")
    infos = []
    for path in tiles:
        with rasterio.open(path) as ds:
            infos.append(
                (
                    path,
                    ds.transform,
                    ds.width,
                    ds.height,
                    ds.crs.to_wkt() if ds.crs else "",
                    ds.dtypes[0],
                    ds.nodata,
                    ds.block_shapes[0],
                )
            )
    first = infos[0]
    res_x, res_y = first[1].a, -first[1].e
    for path, transform, _w, _h, _crs, dtype, _nd, _blk in infos:
        if (
            abs(transform.a - res_x) > 1e-12
            or abs(-transform.e - res_y) > 1e-12
            or transform.b
            or transform.d
        ):
            raise VrtError(f"{path.name}: rezoluție diferită sau rotit")
        if dtype != first[5]:
            raise VrtError(f"{path.name}: tip de date diferit")

    left = min(t[1].c for t in infos)
    top = max(t[1].f for t in infos)
    right = max(t[1].c + t[2] * res_x for t in infos)
    bottom = min(t[1].f - t[3] * res_y for t in infos)
    width = round((right - left) / res_x)
    height = round((top - bottom) / res_y)
    nodata = first[6] if first[6] is not None else NODATA_DEFAULT
    dtype_name = {"float32": "Float32", "int16": "Int16", "float64": "Float64"}.get(first[5])
    if dtype_name is None:
        raise VrtError(f"tip de date neacceptat: {first[5]}")

    root = ET.Element("VRTDataset", rasterXSize=str(width), rasterYSize=str(height))
    ET.SubElement(root, "SRS").text = first[4]
    ET.SubElement(root, "GeoTransform").text = f"{left!r}, {res_x!r}, 0.0, {top!r}, 0.0, {-res_y!r}"
    band = ET.SubElement(root, "VRTRasterBand", dataType=dtype_name, band="1")
    ET.SubElement(band, "NoDataValue").text = repr(float(nodata))
    base = output.parent.resolve()
    for path, transform, w, h, _crs, _dtype, _nd, (block_h, block_w) in infos:
        x_off = round((transform.c - left) / res_x)
        y_off = round((top - transform.f) / res_y)
        try:
            rel = path.resolve().relative_to(base)
        except ValueError:
            rel = Path(path.resolve())
        source = ET.SubElement(band, "SimpleSource")
        ET.SubElement(
            source, "SourceFilename", relativeToVRT="0" if rel.is_absolute() else "1"
        ).text = str(rel)
        ET.SubElement(source, "SourceBand").text = "1"
        ET.SubElement(
            source,
            "SourceProperties",
            RasterXSize=str(w),
            RasterYSize=str(h),
            DataType=dtype_name,
            BlockXSize=str(block_w),
            BlockYSize=str(block_h),
        )
        ET.SubElement(source, "SrcRect", xOff="0", yOff="0", xSize=str(w), ySize=str(h))
        ET.SubElement(
            source, "DstRect", xOff=str(x_off), yOff=str(y_off), xSize=str(w), ySize=str(h)
        )
    output.parent.mkdir(parents=True, exist_ok=True)
    ET.indent(root)
    ET.ElementTree(root).write(output, encoding="utf-8", xml_declaration=False)
    return output

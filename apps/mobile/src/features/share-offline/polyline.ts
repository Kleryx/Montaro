/** Encoded polyline (precision 5) of `[lon, lat]` points; elevation is not kept. */
export type LonLat = readonly [number, number];

const PRECISION = 1e5;

function encodeNumber(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  return out + String.fromCharCode(v + 63);
}

export function encodePolyline(points: readonly LonLat[]): string {
  let lastLat = 0;
  let lastLon = 0;
  let out = '';
  for (const [lon, lat] of points) {
    const la = Math.round(lat * PRECISION);
    const lo = Math.round(lon * PRECISION);
    out += encodeNumber(la - lastLat) + encodeNumber(lo - lastLon);
    lastLat = la;
    lastLon = lo;
  }
  return out;
}

/** Decodes an encoded polyline; returns `null` when the text is not a valid polyline. */
export function decodePolyline(text: string): LonLat[] | null {
  const values: number[] = [];
  let index = 0;
  while (index < text.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= text.length) return null;
      byte = text.charCodeAt(index++) - 63;
      if (byte < 0 || byte > 63) return null;
      result |= (byte & 0x1f) << shift;
      shift += 5;
      if (shift > 35) return null;
    } while (byte >= 0x20);
    values.push(result & 1 ? ~(result >> 1) : result >> 1);
  }
  if (values.length % 2 !== 0) return null;
  const points: LonLat[] = [];
  let lat = 0;
  let lon = 0;
  for (let i = 0; i < values.length; i += 2) {
    lat += values[i] ?? 0;
    lon += values[i + 1] ?? 0;
    points.push([lon / PRECISION, lat / PRECISION]);
  }
  return points;
}

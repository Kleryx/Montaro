/**
 * A minimal PMTiles v3 reader for the weather rasters (#646): the files sit in R2 and are read with
 * HTTP range requests, without a server in between. Only what `tiles weather` writes is supported:
 * directories without compression or with gzip, tiles without compression. Anything else is an error,
 * never a made-up tile.
 */

export const WEATHER_PROTOCOL = 'montaro-weather';

const HEADER_BYTES = 127;
/** The first request reads the header and, usually, the root directory. */
const FIRST_READ = 16_384;
const COMPRESSION_NONE = 1;
const COMPRESSION_GZIP = 2;
const TILE_TYPE_PNG = 2;
const MAX_LEAF_DEPTH = 3;

export interface PmtilesHeader {
  rootOffset: number;
  rootLength: number;
  leafOffset: number;
  tileDataOffset: number;
  internalCompression: number;
  tileCompression: number;
  tileType: number;
  minZoom: number;
  maxZoom: number;
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
}

interface Entry {
  tileId: number;
  offset: number;
  length: number;
  runLength: number;
}

interface Archive {
  url: string;
  header: PmtilesHeader;
  root: Entry[];
  leaves: Map<number, Promise<Entry[]>>;
}

export class PmtilesError extends Error {}

const archives = new Map<string, Promise<Archive>>();

async function readRange(url: string, offset: number, length: number, signal?: AbortSignal) {
  const response = await fetch(url, {
    headers: { Range: `bytes=${offset}-${offset + length - 1}` },
    signal,
  });
  if (response.status !== 206 && response.status !== 200) {
    throw new PmtilesError(`PMTiles read failed: HTTP ${response.status}`);
  }
  const data = await response.arrayBuffer();
  // A server that ignores Range sends the whole file.
  if (response.status === 200 && data.byteLength > length) return data.slice(offset, offset + length);
  return data;
}

function u64(view: DataView, at: number): number {
  return view.getUint32(at + 4, true) * 2 ** 32 + view.getUint32(at, true);
}

function parseHeader(buffer: ArrayBuffer): PmtilesHeader {
  if (buffer.byteLength < HEADER_BYTES) throw new PmtilesError('PMTiles header too short');
  const view = new DataView(buffer);
  const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, 7));
  if (magic !== 'PMTiles' || view.getUint8(7) !== 3) throw new PmtilesError('Not a PMTiles v3 file');
  return {
    rootOffset: u64(view, 8),
    rootLength: u64(view, 16),
    leafOffset: u64(view, 40),
    tileDataOffset: u64(view, 56),
    internalCompression: view.getUint8(97),
    tileCompression: view.getUint8(98),
    tileType: view.getUint8(99),
    minZoom: view.getUint8(100),
    maxZoom: view.getUint8(101),
    bounds: [
      view.getInt32(102, true) / 1e7,
      view.getInt32(106, true) / 1e7,
      view.getInt32(110, true) / 1e7,
      view.getInt32(114, true) / 1e7,
    ],
  };
}

async function decompress(data: ArrayBuffer, compression: number): Promise<ArrayBuffer> {
  if (compression === COMPRESSION_NONE) return data;
  if (compression !== COMPRESSION_GZIP) {
    throw new PmtilesError(`Unsupported PMTiles compression ${compression}`);
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

function parseDirectory(buffer: ArrayBuffer): Entry[] {
  const bytes = new Uint8Array(buffer);
  let position = 0;
  const varint = (): number => {
    let value = 0;
    let factor = 1;
    for (;;) {
      if (position >= bytes.length) throw new PmtilesError('Truncated PMTiles directory');
      const byte = bytes[position++]!;
      value += (byte & 0x7f) * factor;
      if (byte < 0x80) return value;
      factor *= 128;
    }
  };
  const count = varint();
  const entries: Entry[] = [];
  let lastId = 0;
  for (let i = 0; i < count; i++) {
    lastId += varint();
    entries.push({ tileId: lastId, offset: 0, length: 0, runLength: 1 });
  }
  for (const entry of entries) entry.runLength = varint();
  for (const entry of entries) entry.length = varint();
  for (let i = 0; i < count; i++) {
    const value = varint();
    const entry = entries[i]!;
    const previous = entries[i - 1];
    entry.offset = value === 0 && previous ? previous.offset + previous.length : value - 1;
  }
  return entries;
}

/** The Hilbert tile id of PMTiles v3. */
export function tileId(z: number, x: number, y: number): number {
  let id = (4 ** z - 1) / 3;
  let tx = x;
  let ty = y;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = (tx & s) > 0 ? 1 : 0;
    const ry = (ty & s) > 0 ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        tx = s - 1 - tx;
        ty = s - 1 - ty;
      }
      [tx, ty] = [ty, tx];
    }
  }
  return id;
}

function findEntry(entries: Entry[], id: number): Entry | null {
  let low = 0;
  let high = entries.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const entry = entries[middle]!;
    if (entry.tileId === id) return entry;
    if (entry.tileId < id) low = middle + 1;
    else high = middle - 1;
  }
  // `high` is the last entry before `id`: a run of tiles or a leaf directory may cover it.
  const entry = entries[high];
  if (!entry) return null;
  if (entry.runLength === 0) return entry;
  return id - entry.tileId < entry.runLength ? entry : null;
}

async function loadArchive(url: string): Promise<Archive> {
  const first = await readRange(url, 0, FIRST_READ);
  const header = parseHeader(first);
  if (header.tileType !== TILE_TYPE_PNG || header.tileCompression !== COMPRESSION_NONE) {
    throw new PmtilesError('Unexpected PMTiles tile format');
  }
  const end = header.rootOffset + header.rootLength;
  const raw =
    end <= first.byteLength
      ? first.slice(header.rootOffset, end)
      : await readRange(url, header.rootOffset, header.rootLength);
  const root = parseDirectory(await decompress(raw, header.internalCompression));
  return { url, header, root, leaves: new Map() };
}

/** The archive (header and root directory) of a file, read once and kept. */
export function openArchive(url: string): Promise<Archive> {
  let archive = archives.get(url);
  if (!archive) {
    archive = loadArchive(url);
    archives.set(url, archive);
    // A failed read is not kept, so a later attempt tries again.
    archive.catch(() => archives.delete(url));
  }
  return archive;
}

function leaf(archive: Archive, entry: Entry): Promise<Entry[]> {
  let entries = archive.leaves.get(entry.offset);
  if (!entries) {
    entries = readRange(archive.url, archive.header.leafOffset + entry.offset, entry.length)
      .then((raw) => decompress(raw, archive.header.internalCompression))
      .then(parseDirectory);
    archive.leaves.set(entry.offset, entries);
    entries.catch(() => archive.leaves.delete(entry.offset));
  }
  return entries;
}

/** The PNG bytes of a tile, or `null` when the file has no tile there (no data, not an error). */
export async function readTile(
  url: string,
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  const archive = await openArchive(url);
  const id = tileId(z, x, y);
  let entries = archive.root;
  for (let depth = 0; depth <= MAX_LEAF_DEPTH; depth++) {
    const entry = findEntry(entries, id);
    if (!entry) return null;
    if (entry.runLength > 0) {
      return readRange(url, archive.header.tileDataOffset + entry.offset, entry.length, signal);
    }
    entries = await leaf(archive, entry);
  }
  throw new PmtilesError('PMTiles directory too deep');
}

/** `montaro-weather://<encoded file URL>/{z}/{x}/{y}`, the tile template of a raster source. */
export function weatherTileTemplate(fileUrl: string): string {
  return `${WEATHER_PROTOCOL}://${encodeURIComponent(fileUrl)}/{z}/{x}/{y}`;
}

const TILE_RE = new RegExp(`^${WEATHER_PROTOCOL}://([^/]+)/(\\d+)/(\\d+)/(\\d+)$`);

/** A 1×1 transparent PNG for places where the file has no tile (no value there). */
const EMPTY_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);

let registered = false;

/** Lets MapLibre load `montaro-weather://` tiles; safe to call more than once. */
export async function registerWeatherProtocol(): Promise<void> {
  if (registered) return;
  const { addProtocol } = await import('maplibre-gl');
  if (registered) return;
  registered = true;
  addProtocol(WEATHER_PROTOCOL, async (params, abortController) => {
    const match = TILE_RE.exec(params.url);
    if (!match) throw new PmtilesError(`Bad weather tile URL: ${params.url}`);
    const [, file, z, x, y] = match;
    const data = await readTile(
      decodeURIComponent(file!),
      Number(z),
      Number(x),
      Number(y),
      abortController.signal,
    );
    return { data: data ?? EMPTY_PNG.slice().buffer };
  });
}

/// <reference lib="webworker" />
/**
 * Cast shadows of the relief for one map tile (#713), off the main thread so the map never stalls.
 *
 * In: the terrain tile URL template (Terrarium PNG, `terrain.pmtiles` through Martin), the tile and
 * the sun (azimuth from north, clockwise; elevation above the horizon). Out: a PNG of the same tile,
 * transparent where the sun shines and shaded where the relief hides it.
 *
 * Only the relief counts: no forest, buildings or clouds. The 3×3 block of tiles around the tile is
 * read so shadows cast from a neighbouring tile are not cut at the edge.
 */

interface Request {
  id: number;
  template: string;
  z: number;
  x: number;
  y: number;
  azimuth: number;
  elevation: number;
}

const SIZE = 256;
const BLOCK = SIZE * 3;
const EARTH = 40_075_016.686;
/** Shaded pixels: a cold, half-transparent blue that keeps the map readable under it. */
const SHADE = [24, 38, 74, 135] as const;

const scope = self as unknown as DedicatedWorkerGlobalScope;

async function readTile(
  template: string,
  z: number,
  x: number,
  y: number,
): Promise<Float32Array | null> {
  const n = 2 ** z;
  if (y < 0 || y >= n) return null;
  const wrapped = ((x % n) + n) % n;
  const url = template
    .replace('{z}', String(z))
    .replace('{x}', String(wrapped))
    .replace('{y}', String(y));
  const response = await fetch(url);
  // Outside the data (a 204 or 404 at the edge of Romania): no relief there.
  if (!response.ok || response.status === 204) return null;
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D context in the worker');
  context.drawImage(bitmap, 0, 0, SIZE, SIZE);
  const { data } = context.getImageData(0, 0, SIZE, SIZE);
  const heights = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < heights.length; i++) {
    // Terrarium: metres = R * 256 + G + B / 256 - 32768.
    heights[i] = data[i * 4]! * 256 + data[i * 4 + 1]! + data[i * 4 + 2]! / 256 - 32768;
  }
  return heights;
}

async function shadowTile(request: Request): Promise<ArrayBuffer> {
  const { template, z, x, y, azimuth, elevation } = request;
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D context in the worker');
  const image = context.createImageData(SIZE, SIZE);
  const out = image.data;

  if (elevation <= 0) {
    // The sun is below the horizon: everything is in the shade.
    for (let i = 0; i < SIZE * SIZE; i++) out.set(SHADE, i * 4);
  } else {
    const tiles = await Promise.all(
      [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => readTile(template, z, x + dx, y + dy))),
    );
    const centre = tiles[4];
    if (centre) {
      const block = new Float32Array(BLOCK * BLOCK);
      let highest = -Infinity;
      tiles.forEach((tile, index) => {
        const ox = (index % 3) * SIZE;
        const oy = Math.floor(index / 3) * SIZE;
        for (let row = 0; row < SIZE; row++) {
          for (let col = 0; col < SIZE; col++) {
            const h = tile ? tile[row * SIZE + col]! : 0;
            block[(oy + row) * BLOCK + ox + col] = h;
            if (h > highest) highest = h;
          }
        }
      });

      // Metres per pixel at the latitude of the tile's centre (Web Mercator).
      const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z)));
      const metres = (EARTH * Math.cos(lat)) / (SIZE * 2 ** z);
      const rad = Math.PI / 180;
      // One pixel step towards the sun (north is up, so y grows to the south).
      const stepX = Math.sin(azimuth * rad);
      const stepY = -Math.cos(azimuth * rad);
      const rise = Math.tan(elevation * rad) * metres; // metres the ray climbs per pixel

      for (let row = 0; row < SIZE; row++) {
        for (let col = 0; col < SIZE; col++) {
          const bx = col + SIZE;
          const by = row + SIZE;
          const h0 = block[by * BLOCK + bx]!;
          // Beyond this distance no terrain in the block can rise above the ray.
          const limit = Math.min(SIZE, (highest - h0) / rise);
          let shaded = false;
          for (let d = 1; d <= limit; d++) {
            const px = Math.round(bx + stepX * d);
            const py = Math.round(by + stepY * d);
            if (px < 0 || py < 0 || px >= BLOCK || py >= BLOCK) break;
            if (block[py * BLOCK + px]! > h0 + rise * d) {
              shaded = true;
              break;
            }
          }
          if (shaded) out.set(SHADE, (row * SIZE + col) * 4);
        }
      }
    }
  }

  context.putImageData(image, 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return blob.arrayBuffer();
}

scope.onmessage = async (event: MessageEvent<Request>) => {
  const request = event.data;
  try {
    const data = await shadowTile(request);
    scope.postMessage({ id: request.id, data }, [data]);
  } catch (error) {
    scope.postMessage({
      id: request.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

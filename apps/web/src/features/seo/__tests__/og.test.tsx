// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';

import { OG_SIZE, renderTrailImage } from '../OgImage';

async function png(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { bytes, view: new DataView(bytes.buffer) };
}

describe('opengraph image', () => {
  it('renders a 1200×630 PNG for a full trail, a sparse one and a missing one', async () => {
    const sparse = { ...FULL, marking: null, length_m: null, ascent_m: null };
    for (const loaded of [
      { kind: 'ok', trail: FULL },
      { kind: 'ok', trail: sparse },
      { kind: 'retired', details: {} },
      { kind: 'missing' },
    ] as const) {
      for (const locale of ['ro', 'en'] as const) {
        const response = renderTrailImage(loaded, locale);
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('image/png');
        const { bytes, view } = await png(response);
        expect(Array.from(bytes.slice(1, 4))).toEqual([0x50, 0x4e, 0x47]);
        expect(view.getUint32(16)).toBe(OG_SIZE.width);
        expect(view.getUint32(20)).toBe(OG_SIZE.height);
      }
    }
  });
});

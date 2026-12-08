import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { POI_ICON_SVG } from '../poiIcons';

const SPRITES = path.resolve(__dirname, '../../../../../../packages/map-style/sprites/svg');

describe('POI_ICON_SVG', () => {
  it('has the same content as the sprite files', () => {
    const categories = Object.keys(POI_ICON_SVG);
    expect(categories).toHaveLength(21);
    for (const category of categories) {
      const file = readFileSync(path.join(SPRITES, `poi-${category}.svg`), 'utf8').trim();
      expect(POI_ICON_SVG[category]).toBe(file);
    }
  });
});

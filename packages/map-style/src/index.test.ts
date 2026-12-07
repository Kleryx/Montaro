import { describe, expect, it } from 'vitest';

import * as pkg from './index';

describe('@montaro/map-style', () => {
  it('exportă API-ul public', () => {
    expect(pkg.buildStyle).toBeTypeOf('function');
    expect(pkg.getLegendEntries).toBeTypeOf('function');
    expect(pkg.MAP_LAYER_GROUPS).toContain('trails');
  });
});

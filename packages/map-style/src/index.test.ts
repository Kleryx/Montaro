import { describe, expect, it } from 'vitest';

import * as pkg from './index';

describe('@montaro/map-style', () => {
  it('se poate importa', () => {
    expect(pkg).toBeDefined();
  });
});

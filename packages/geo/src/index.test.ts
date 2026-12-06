import { describe, expect, it } from 'vitest';

import * as pkg from './index';

describe('@montaro/geo', () => {
  it('se poate importa', () => {
    expect(pkg).toBeDefined();
  });
});

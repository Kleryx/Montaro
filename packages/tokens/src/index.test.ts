import { describe, expect, it } from 'vitest';

import * as pkg from './index';

describe('@montaro/tokens', () => {
  it('se poate importa', () => {
    expect(pkg).toBeDefined();
  });
});

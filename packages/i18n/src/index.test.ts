import { describe, expect, it } from 'vitest';

import * as pkg from './index';

describe('@montaro/i18n', () => {
  it('se poate importa', () => {
    expect(pkg).toBeDefined();
  });
});

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadMessages } from './messages';

const LOCALES = path.resolve(__dirname, '../../../../packages/i18n/locales');

describe('loadMessages', () => {
  it('încarcă fiecare fișier JSON ca namespace, fără listă manuală', async () => {
    const ro = await loadMessages('ro', LOCALES);
    expect(ro).toHaveProperty('common.nav.explore', 'Explorează');
    const en = await loadMessages('en', LOCALES);
    expect(en).toHaveProperty('common.nav.explore', 'Explore');
  });
});

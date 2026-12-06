import { readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadMessages } from './messages';
import { routing } from './routing';

const LOCALES = path.resolve(__dirname, '../../../../packages/i18n/locales');

describe('loadMessages', () => {
  it.each(routing.locales)('include fiecare fișier JSON din %s, fără listă manuală', (locale) => {
    const files = readdirSync(path.join(LOCALES, locale))
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.replace('.json', ''))
      .sort();
    expect(Object.keys(loadMessages(locale)).sort()).toEqual(files);
  });

  it('are textele în limba cerută', () => {
    expect(loadMessages('ro')).toHaveProperty('common.nav.explore', 'Explorează');
    expect(loadMessages('en')).toHaveProperty('common.nav.explore', 'Explore');
  });
});

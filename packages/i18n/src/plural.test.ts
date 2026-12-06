import { readFileSync } from 'node:fs';
import path from 'node:path';

import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';

function message(locale: string, key: string): string {
  const file = path.resolve(__dirname, '..', 'locales', locale, 'common.json');
  const value = (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)[key];
  if (typeof value !== 'string') throw new Error(`lipsește ${locale}/common.${key}`);
  return value;
}

describe('pluralele pentru common.trails_count', () => {
  const ro = new IntlMessageFormat(message('ro', 'trails_count'), 'ro');
  it.each([
    [0, '0 trasee'],
    [1, '1 traseu'],
    [2, '2 trasee'],
    [19, '19 trasee'],
    [20, '20 de trasee'],
    [101, '101 trasee'],
    [120, '120 de trasee'],
  ])('ro: %s → %s', (count, expected) => {
    expect(ro.format({ count })).toBe(expected);
  });

  it('en: 1 trail, 2 trails', () => {
    const en = new IntlMessageFormat(message('en', 'trails_count'), 'en');
    expect(en.format({ count: 1 })).toBe('1 trail');
    expect(en.format({ count: 2 })).toBe('2 trails');
  });
});

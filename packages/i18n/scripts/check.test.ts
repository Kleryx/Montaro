import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { checkLocales } from './check-locales';

type Files = Record<string, Record<string, unknown>>;

function fixture(files: Files): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'locales-'));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), JSON.stringify(content));
  }
  return dir;
}

const valid: Files = {
  'ro/trail-page.json': {
    title: 'Traseu',
    count: '{n, plural, one {# traseu} few {# trasee} other {# de trasee}}',
  },
  'en/trail-page.json': { title: 'Trail', count: '{n, plural, one {# trail} other {# trails}}' },
};

describe('verificarea traducerilor', () => {
  it('trece pe traducerile reale ale proiectului', () => {
    expect(checkLocales(path.resolve(__dirname, '..', 'locales'))).toEqual([]);
  });

  it('trece pe un exemplu corect', () => {
    expect(checkLocales(fixture(valid))).toEqual([]);
  });

  it('găsește o cheie lipsă în en', () => {
    const dir = fixture({
      ...valid,
      'en/trail-page.json': { count: '{n, plural, one {# trail} other {# trails}}' },
    });
    expect(checkLocales(dir)).toEqual(['en/trail-page.json → title: cheia lipsește']);
  });

  it('găsește ş cu sedilă în ro', () => {
    const dir = fixture({
      ...valid,
      'ro/trail-page.json': { ...valid['ro/trail-page.json'], title: 'Şaua' },
    });
    expect(checkLocales(dir)).toEqual([
      'ro/trail-page.json → title: folosește ș/ț cu virgulă, nu ş/ţ cu sedilă',
    ]);
  });

  it('găsește un mesaj ICU invalid', () => {
    const dir = fixture({
      ...valid,
      'en/trail-page.json': { title: 'Trail', count: '{n, plural, one {# trail}' },
    });
    const problems = checkLocales(dir);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^en\/trail-page.json → count: mesaj ICU invalid/);
  });

  it('găsește text gol și nume de fișier greșit', () => {
    const dir = fixture({
      'ro/TrailPage.json': { title: '' },
      'en/TrailPage.json': { title: 'Trail' },
    });
    expect(checkLocales(dir)).toEqual([
      'ro/TrailPage.json: numele fișierului trebuie să fie kebab-case',
      'ro/TrailPage.json → title: text gol',
      'en/TrailPage.json: numele fișierului trebuie să fie kebab-case',
    ]);
  });

  it('scriptul iese cu cod 1 și numește fișierul și cheia', () => {
    const dir = fixture({
      ...valid,
      'en/trail-page.json': { count: '{n, plural, one {# trail} other {# trails}}' },
    });
    let output = '';
    let code = 0;
    try {
      execFileSync('node', ['--import', './scripts/register.mjs', 'scripts/check.ts', dir], {
        cwd: path.resolve(__dirname, '..'),
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (error) {
      const failure = error as { status: number; stderr: string };
      code = failure.status;
      output = failure.stderr;
    }
    expect(code).toBe(1);
    expect(output).toContain('en/trail-page.json → title: cheia lipsește');
  });
});

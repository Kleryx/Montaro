import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { GUIDE_SLUGS, guidesDir, loadGuide, parseGuide } from '../content';

const LOCALES = ['ro', 'en'] as const;

describe('ghiduri: antete și surse', () => {
  for (const locale of LOCALES) {
    for (const slug of GUIDE_SLUGS) {
      it(`${slug}.${locale}.md are antetul complet și surse`, () => {
        const guide = loadGuide(slug, locale);
        expect(guide.title).not.toBe('');
        expect(guide.description).not.toBe('');
        expect(guide.lang).toBe(locale);
        expect(guide.sources.length).toBeGreaterThan(0);
        for (const source of guide.sources) expect(source.url).toMatch(/^https:\/\//);
        expect(guide.body.length).toBeGreaterThan(100);
      });
    }
  }

  it('există exact fișierele așteptate, în ambele limbi', () => {
    const files = readdirSync(guidesDir())
      .filter((f) => f.endsWith('.md'))
      .sort();
    const expected = GUIDE_SLUGS.flatMap((slug) => LOCALES.map((l) => `${slug}.${l}.md`)).sort();
    expect(files).toEqual(expected);
  });

  it('refuză un ghid fără antet sau cu antet incomplet', () => {
    expect(() => parseGuide('fără antet', 'marcaje')).toThrow();
    expect(() => parseGuide('---\ntitle: "x"\n---\ntext', 'marcaje')).toThrow();
  });

  it('ghidurile fără reviewed_by sunt marcate ca neverificate', () => {
    for (const locale of LOCALES) {
      for (const slug of GUIDE_SLUGS) expect(loadGuide(slug, locale).reviewedBy).toBeNull();
    }
  });
});

describe('glosar', () => {
  for (const locale of LOCALES) {
    it(`glosarul (${locale}) are cel puțin 40 de termeni, fiecare cu traducere`, () => {
      const lines = loadGuide('glosar', locale)
        .body.split('\n')
        .filter((line) => line.startsWith('- '));
      expect(lines.length).toBeGreaterThanOrEqual(40);
      for (const line of lines) {
        const match = /^- \*\*([^*]+)\*\* — ([^.]+)\./.exec(line);
        expect(match, line).not.toBeNull();
        expect(match?.[2]?.trim().length).toBeGreaterThan(1);
      }
    });
  }

  it('aceiași termeni în română și engleză', () => {
    const terms = (locale: 'ro' | 'en') =>
      loadGuide('glosar', locale)
        .body.split('\n')
        .filter((l) => l.startsWith('- '))
        .map((l) => /\*\*([^*]+)\*\*/.exec(l)?.[1]);
    expect(terms('en')).toEqual(terms('ro'));
  });

  it('conține termenii ceruți de issue', () => {
    const body = loadGuide('glosar', 'ro').body;
    for (const term of [
      'cabană',
      'refugiu',
      'stână',
      'șa',
      'creastă',
      'căldare glaciară',
      'izvor',
    ]) {
      expect(body).toContain(`**${term}**`);
    }
  });
});

describe('reguli de produs', () => {
  it('niciun ghid nu numește traseele sau condițiile sigure', () => {
    for (const locale of LOCALES) {
      for (const slug of GUIDE_SLUGS) {
        const text = loadGuide(slug, locale).body.toLowerCase();
        for (const word of ['fără pericol', 'garantat sigur', 'is safe', 'risk-free']) {
          expect(text).not.toContain(word);
        }
      }
    }
  });
});

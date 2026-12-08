import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';

import { buildTrailMetadata, trailDescription, trailTitle } from '../metadata';

const FACTS = { ...FULL, ascent_m: 1150, duration_s: 15300 };
const EMPTY = {
  ...FULL,
  marking: null,
  length_m: null,
  ascent_m: null,
  duration_s: null,
};

describe('trail title and description', () => {
  it('are complete for a full trail, in Romanian', () => {
    expect(trailTitle(FACTS, 'ro')).toBe(
      'Poiana Izvoarelor – Cabana Exemplu – bandă roșie, 9,8 km | Montaro',
    );
    expect(trailDescription(FACTS, 'ro')).toBe(
      'Traseu de 9,8 km, 1150 m urcare, durată estimată 4 h 15 min.',
    );
  });

  it('are complete for a full trail, in English', () => {
    expect(trailTitle(FACTS, 'en')).toBe(
      'Poiana Izvoarelor – Cabana Exemplu – red stripe, 9.8 km | Montaro',
    );
    expect(trailDescription(FACTS, 'en')).toBe(
      'Trail of 9.8 km, 1150 m ascent, estimated duration 4 h 15 min.',
    );
  });

  it('leave out unknown values and never say null', () => {
    const partial = { ...EMPTY, length_m: 5000, duration_s: 3600 };
    expect(trailTitle(partial, 'ro')).toBe('Poiana Izvoarelor – Cabana Exemplu – 5,0 km | Montaro');
    expect(trailDescription(partial, 'ro')).toBe('Traseu de 5,0 km, durată estimată 1 h.');
    for (const locale of ['ro', 'en'] as const) {
      const text = [trailTitle(EMPTY, locale), trailDescription(EMPTY, locale)].join(' ');
      expect(text).not.toMatch(/null|undefined|NaN|\b0 m\b/);
    }
    expect(trailTitle(EMPTY, 'en')).toBe('Poiana Izvoarelor – Cabana Exemplu | Montaro');
  });

  it('treats a marking with unknown shape and colour as unknown', () => {
    const unknown = { ...EMPTY, marking: { shape: 'unknown', color: 'unknown' } as const };
    expect(trailTitle(unknown, 'en')).toBe('Poiana Izvoarelor – Cabana Exemplu | Montaro');
  });
});

describe('buildTrailMetadata', () => {
  it('has canonical and ro/en alternates, and is indexable', () => {
    const metadata = buildTrailMetadata(FULL.slug, 'en', { kind: 'ok', trail: FULL });
    expect(metadata.alternates?.canonical).toBe(`http://localhost:3000/en/trails/${FULL.slug}`);
    expect(metadata.alternates?.languages).toEqual({
      ro: `http://localhost:3000/trails/${FULL.slug}`,
      en: `http://localhost:3000/en/trails/${FULL.slug}`,
      'x-default': `http://localhost:3000/trails/${FULL.slug}`,
    });
    expect(metadata.robots).toBeUndefined();
  });

  it('marks a retired trail noindex', () => {
    const retired = buildTrailMetadata(FULL.slug, 'ro', {
      kind: 'retired',
      details: { name: 'Vechi' },
    });
    expect(retired.robots).toMatchObject({ index: false });
    expect(retired.title).toBe('Vechi | Montaro');
    const flagged = buildTrailMetadata(FULL.slug, 'ro', {
      kind: 'ok',
      trail: { ...FULL, status: 'retired' },
    });
    expect(flagged.robots).toMatchObject({ index: false });
  });

  it('does not index a missing or unavailable trail', () => {
    for (const kind of ['missing', 'unavailable'] as const) {
      expect(buildTrailMetadata('x', 'ro', { kind }).robots).toMatchObject({ index: false });
    }
  });
});

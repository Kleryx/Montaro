import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SearchItem } from '../api';
import { formatLength, hitHref, trailMarkingText } from '../hit';
import { addRecent, loadRecent, MAX_RECENT, RECENT_KEY } from '../recent';

const base = { name: 'x' } as const;

describe('hitHref', () => {
  it('trasee, locuri și zone', () => {
    expect(hitHref({ ...base, type: 'trail', id: 'i', slug: 'omu' })).toBe('/trails/omu');
    expect(hitHref({ ...base, type: 'trail', id: 'i', slug: null })).toBe('/trails/i');
    expect(hitHref({ ...base, type: 'poi', id: 'p' })).toBe('/places/p');
    expect(hitHref({ ...base, type: 'area', id: 'a b' })).toBe('/?area_id=a%20b');
  });
});

describe('formatLength', () => {
  const ro = (value: number, options: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat('ro', options).format(value);
  it('metri sub 1 km, altfel kilometri', () => {
    expect(formatLength(850, ro)).toBe('850 m');
    expect(formatLength(9800, ro)).toBe('9,8 km');
    expect(formatLength(123400, ro)).toBe('123 km');
  });
});

describe('trailMarkingText', () => {
  it('textul marcajului și, fără marcaj, mesajul de lipsă', () => {
    const trail = { ...base, type: 'trail', id: 'i', marking: { shape: 'stripe', color: 'red' } };
    expect(trailMarkingText(trail as SearchItem, 'ro')).toBe('bandă roșie');
    expect(trailMarkingText({ ...trail, marking: null } as SearchItem, 'en')).toBe(
      'no marking information',
    );
  });
});

describe('recent', () => {
  beforeEach(() => window.localStorage.clear());

  it('păstrează ultimele 8, cele noi primele, fără dubluri', () => {
    for (let i = 0; i < 12; i += 1) addRecent(`căutare ${i}`);
    addRecent('Căutare 5');
    const recent = loadRecent();
    expect(recent).toHaveLength(MAX_RECENT);
    expect(recent[0]).toBe('Căutare 5');
    expect(recent.filter((v) => v.toLowerCase() === 'căutare 5')).toHaveLength(1);
  });

  it('ignoră textul gol și valorile stricate', () => {
    expect(addRecent('   ')).toEqual([]);
    window.localStorage.setItem(RECENT_KEY, '{nu e json');
    expect(loadRecent()).toEqual([]);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify({ a: 1 }));
    expect(loadRecent()).toEqual([]);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['a', 3, 'b']));
    expect(loadRecent()).toEqual(['a', 'b']);
  });

  it('nu aruncă dacă scrierea e blocată', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(addRecent('bucegi')).toEqual(['bucegi']);
  });
});

import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyFilters,
  countActive,
  EMPTY_FILTERS,
  parseFilters,
  type TrailFilters,
} from '../filters';
import { useTrailFilters } from '../useTrailFilters';

let current = new URLSearchParams();
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useSearchParams: () => current }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/explore',
  useRouter: () => ({ replace }),
}));

const AREA = '3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f';
const BBOX = 'bbox=25.3,45.3,25.6,45.5';

beforeEach(() => {
  replace.mockClear();
  current = new URLSearchParams();
});

const parse = (query: string) => parseFilters(new URLSearchParams(query));

describe('parseFilters', () => {
  it('fără parametri dă valorile implicite', () => {
    expect(parse('')).toEqual(EMPTY_FILTERS);
  });

  it('citește toți parametrii din contract', () => {
    const filters = parse(
      `activity=mtb&length_min=5000&length_max=20000&ascent_max=1500&duration_max=21600` +
        `&effort=3&effort=1&sac_max=T3&include_unknown=false&marking_shape=stripe` +
        `&marking_shape=dot&marking_color=red&area_id=${AREA}&loop=true&has_hut=true` +
        `&has_water=true&sort=length_desc`,
    );
    expect(filters).toEqual({
      activity: 'mtb',
      lengthMin: 5000,
      lengthMax: 20000,
      ascentMin: null,
      ascentMax: 1500,
      durationMax: 21600,
      effort: [1, 3],
      sacMax: 'T3',
      includeUnknown: false,
      markingShape: ['stripe', 'dot'],
      markingColor: ['red'],
      areaId: AREA,
      loop: true,
      hasHut: true,
      hasWater: true,
      family: false,
      dogAllowed: false,
      wheelchair: false,
      sort: 'length_desc',
    });
  });

  it('ignoră parametrii invalizi, fără eroare', () => {
    const filters = parse(
      `activity=zbor&length_min=-5&length_max=abc&ascent_max=1.5&duration_max=&effort=9` +
        `&effort=2&effort=x&sac_max=T9&marking_shape=hexagon&marking_color=verde` +
        `&area_id=nu-e-uuid&loop=poate&has_hut=da&sort=aleator`,
    );
    expect(filters).toEqual({ ...EMPTY_FILTERS, effort: [2] });
  });

  it('un interval răsturnat (max sub min) ignoră maximul', () => {
    const filters = parse('length_min=20000&length_max=5000&ascent_min=900&ascent_max=100');
    expect(filters.lengthMin).toBe(20000);
    expect(filters.lengthMax).toBeNull();
    expect(filters.ascentMax).toBeNull();
  });

  it('sortarea după distanță cere `near`', () => {
    expect(parse('sort=distance').sort).toBe('relevance');
    expect(parse('sort=distance&near=25.4,45.4').sort).toBe('distance');
    expect(parse('sort=distance&near=aici').sort).toBe('relevance');
  });

  it('nu repetă valorile duble', () => {
    expect(parse('effort=2&effort=2&marking_color=red&marking_color=red')).toMatchObject({
      effort: [2],
      markingColor: ['red'],
    });
  });
});

describe('applyFilters', () => {
  it('păstrează bbox și alți parametri, scoate cursorul', () => {
    const base = new URLSearchParams(`${BBOX}&q=omu&near=25.4,45.4&cursor=abc&effort=1`);
    const next = applyFilters(base, { ...EMPTY_FILTERS, effort: [2] });
    expect(next.get('bbox')).toBe('25.3,45.3,25.6,45.5');
    expect(next.get('q')).toBe('omu');
    expect(next.get('near')).toBe('25.4,45.4');
    expect(next.has('cursor')).toBe(false);
    expect(next.getAll('effort')).toEqual(['2']);
  });

  it('nu scrie valorile implicite', () => {
    expect(applyFilters(new URLSearchParams(), EMPTY_FILTERS).toString()).toBe('');
  });

  it('încărcarea URL-ului restaurează filtrele', () => {
    const filters: TrailFilters = {
      activity: 'ski_touring',
      lengthMin: 3000,
      lengthMax: 12000,
      ascentMin: null,
      ascentMax: 800,
      durationMax: 7200,
      effort: [2, 4],
      sacMax: 'T2',
      includeUnknown: false,
      markingShape: ['triangle'],
      markingColor: ['blue', 'unknown'],
      areaId: AREA,
      loop: false,
      hasHut: true,
      hasWater: true,
      family: true,
      dogAllowed: true,
      wheelchair: true,
      sort: 'ascent_asc',
    };
    expect(parseFilters(applyFilters(new URLSearchParams(), filters))).toEqual(filters);
  });
});

describe('countActive', () => {
  it('numără fiecare grup o singură dată, fără sortare', () => {
    expect(countActive(EMPTY_FILTERS)).toBe(0);
    expect(countActive({ ...EMPTY_FILTERS, sort: 'length_asc' })).toBe(0);
    expect(countActive({ ...EMPTY_FILTERS, lengthMin: 1000, lengthMax: 9000 })).toBe(1);
    expect(countActive({ ...EMPTY_FILTERS, effort: [1, 2, 3] })).toBe(1);
    expect(countActive({ ...EMPTY_FILTERS, sacMax: 'T2', includeUnknown: false })).toBe(1);
    expect(
      countActive({
        ...EMPTY_FILTERS,
        activity: 'mtb',
        ascentMax: 500,
        durationMax: 3600,
        markingShape: ['dot'],
        markingColor: ['red'],
        areaId: AREA,
        loop: false,
        hasHut: true,
        hasWater: true,
      }),
    ).toBe(9);
  });
});

describe('useTrailFilters', () => {
  it('citește filtrele din URL și le numără', () => {
    current = new URLSearchParams(`${BBOX}&effort=2&has_hut=true`);
    const { result } = renderHook(() => useTrailFilters());
    expect(result.current.filters.effort).toEqual([2]);
    expect(result.current.filters.hasHut).toBe(true);
    expect(result.current.activeCount).toBe(2);
    expect(result.current.canSortByDistance).toBe(false);
  });

  it('setFilters scrie în URL, păstrând bbox', () => {
    current = new URLSearchParams(BBOX);
    const { result } = renderHook(() => useTrailFilters());
    result.current.setFilters({ effort: [2], hasWater: true });
    expect(replace).toHaveBeenCalledWith(
      '/explore?bbox=25.3%2C45.3%2C25.6%2C45.5&effort=2&has_water=true',
      { scroll: false },
    );
  });

  it('Resetează golește filtrele și păstrează bbox', () => {
    current = new URLSearchParams(`${BBOX}&effort=2&sac_max=T3&marking_color=red&cursor=x`);
    const { result } = renderHook(() => useTrailFilters());
    result.current.reset();
    expect(replace).toHaveBeenCalledWith('/explore?bbox=25.3%2C45.3%2C25.6%2C45.5', {
      scroll: false,
    });
  });

  it('fără bbox, Resetează duce la adresa curată', () => {
    current = new URLSearchParams('effort=2');
    const { result } = renderHook(() => useTrailFilters());
    result.current.reset();
    expect(replace).toHaveBeenCalledWith('/explore', { scroll: false });
  });

  it('URL cu parametri invalizi nu aruncă', () => {
    current = new URLSearchParams('effort=99&sort=zzz&area_id=1');
    const { result } = renderHook(() => useTrailFilters());
    expect(result.current.filters).toEqual(EMPTY_FILTERS);
    expect(result.current.activeCount).toBe(0);
  });
});

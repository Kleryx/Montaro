import { describe, expect, it } from 'vitest';

import { FULL, MINIMAL } from '@/features/trail-page/__tests__/fixtures';
import type { TrailDetail } from '@/features/trail-page/api';
import type { TrailProfile } from '@/features/trail-profile/api';

import { buildNarrative, type NarrativeStage } from '../narrative';

const poi = (id: string, name: string, at: number, ele: number | null, off = 10) => ({
  id,
  category: 'alpine_hut',
  name,
  ele_m: ele,
  distance_along_m: at,
  distance_from_trail_m: off,
  geometry: { type: 'Point' as const, coordinates: [25.46, 45.41] as [number, number] },
});

const TRAIL: TrailDetail = {
  ...FULL,
  from_name: 'Start',
  to_name: 'Final',
  length_m: 4000,
  pois: [poi('c', 'C', 3000, 1300), poi('a', 'A', 1000, 1100), poi('b', 'B', 2000, 1200)],
};
// Climbs 100 m per kilometre.
const PROFILE: TrailProfile = {
  direction: 'forward',
  sample_interval_m: 1000,
  distances_m: [0, 1000, 2000, 3000, 4000],
  elevations_m: [1000, 1100, 1200, 1300, 1400],
  parts: [{ start_index: 0, end_index: 4 }],
  ascent_m: 400,
  descent_m: 0,
  steepest: [],
};

const stages = (items: ReturnType<typeof buildNarrative>) =>
  items.filter((i): i is NarrativeStage => i.kind === 'stage');

describe('buildNarrative', () => {
  it('cu 3 POI are 4 etape cu distanțele și urcările corecte', () => {
    const s = stages(buildNarrative(TRAIL, PROFILE, 'ro'));
    expect(s).toHaveLength(4);
    expect(s.map((x) => [x.from, x.to])).toEqual([
      ['Start', 'A'],
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'Final'],
    ]);
    for (const stage of s) {
      expect(stage.distance).toBe('1,0 km');
      expect(stage.ascent).toBe('100 m');
      expect(stage.descent).toBe('0 m');
    }
    expect(s[0]?.fromAltitude).toBe('1.000 m');
    expect(s[3]?.toAltitude).toBe('1.400 m');
  });

  it('ignoră POI fără nume sau la peste 50 m de traseu', () => {
    const trail = { ...TRAIL, pois: [poi('x', 'Departe', 1000, 1, 51), poi('y', '', 2000, 1)] };
    expect(stages(buildNarrative(trail, PROFILE, 'ro'))).toHaveLength(1);
  });

  it('sensul invers produce etapele în ordine inversă', () => {
    const reverse: TrailProfile = {
      ...PROFILE,
      direction: 'reverse',
      elevations_m: [1400, 1300, 1200, 1100, 1000],
      ascent_m: 0,
      descent_m: 400,
    };
    const s = stages(buildNarrative(TRAIL, reverse, 'ro', 'reverse'));
    expect(s.map((x) => [x.from, x.to])).toEqual([
      ['Final', 'C'],
      ['C', 'B'],
      ['B', 'A'],
      ['A', 'Start'],
    ]);
    expect(s[0]?.ascent).toBe('0 m');
    expect(s[0]?.descent).toBe('100 m');
  });

  it('fără profil: etape fără urcări și coborâri (necunoscut), nu 0', () => {
    const s = stages(buildNarrative(TRAIL, null, 'ro'));
    expect(s).toHaveLength(4);
    expect(s.every((x) => x.ascent === null && x.descent === null)).toBe(true);
    expect(s[0]?.fromAltitude).toBeNull();
    expect(s[0]?.toAltitude).toBe('1.100 m');
  });

  it('o altitudine lipsă din profil face urcarea necunoscută', () => {
    const profile = { ...PROFILE, elevations_m: [1000, null, 1200, 1300, 1400] };
    const s = stages(buildNarrative(TRAIL, profile, 'ro'));
    expect(s[0]?.ascent).toBeNull();
    expect(s[2]?.ascent).toBe('100 m');
  });

  it('textul în engleză folosește aceleași date', () => {
    const ro = stages(buildNarrative(TRAIL, PROFILE, 'ro'));
    const en = stages(buildNarrative(TRAIL, PROFILE, 'en'));
    expect(en[0]?.fromAltitude).toBe('1,000 m');
    expect(en.map((x) => x.to)).toEqual(ro.map((x) => x.to));
    expect(en.map((x) => x.ascent)).toEqual(ro.map((x) => x.ascent));
  });

  it('marcajul apare o singură dată, la început; lipsa lui e necunoscută', () => {
    const items = buildNarrative(TRAIL, PROFILE, 'ro');
    expect(items.filter((i) => i.kind === 'marking')).toHaveLength(1);
    expect(items[0]).toEqual({ kind: 'marking', marking: 'bandă roșie' });
    expect(buildNarrative(MINIMAL, null, 'ro')[0]).toEqual({ kind: 'marking', marking: null });
  });

  it('golurile din date apar cu kilometrii lor', () => {
    const profile = {
      ...PROFILE,
      parts: [
        { start_index: 0, end_index: 1 },
        { start_index: 3, end_index: 4 },
      ],
    };
    const gaps = buildNarrative(TRAIL, profile, 'ro').filter((i) => i.kind === 'gap');
    expect(gaps).toEqual([{ kind: 'gap', from: '1,0', to: '3,0' }]);
  });

  it('încheierea are lungimea, urcarea, coborârea și durata', () => {
    const last = buildNarrative(TRAIL, PROFILE, 'ro').at(-1);
    expect(last).toEqual({
      kind: 'summary',
      length: '4,0 km',
      ascent: '400 m',
      descent: '0 m',
      duration: { hours: 4, minutes: 0 },
    });
    expect(buildNarrative(MINIMAL, null, 'ro').at(-1)).toMatchObject({
      length: null,
      ascent: null,
      duration: null,
    });
  });
});

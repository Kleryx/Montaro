import { describe, expect, it } from 'vitest';

import {
  type LandmarkPoi,
  bearingDegrees,
  describePosition,
  directionOf,
  distanceMeters,
} from './position-description';

const HUT: LandmarkPoi = {
  name: 'Cabana X',
  category: 'alpine_hut',
  lon: 25.45,
  lat: 45.4,
  ele_m: 1500,
};
const M_PER_DEG_LAT = 111_195;

/** A point `meters` from the hut, towards `bearing` degrees. */
function around(bearing: number, meters: number) {
  const north = Math.cos((bearing * Math.PI) / 180) * meters;
  const east = Math.sin((bearing * Math.PI) / 180) * meters;
  return {
    lat: HUT.lat + north / M_PER_DEG_LAT,
    lon: HUT.lon + east / (M_PER_DEG_LAT * Math.cos((HUT.lat * Math.PI) / 180)),
  };
}

describe('describePosition', () => {
  const cases: [number, string, string, string][] = [
    [0, 'N', 'nord', 'north'],
    [45, 'NE', 'nord-est', 'north-east'],
    [90, 'E', 'est', 'east'],
    [135, 'SE', 'sud-est', 'south-east'],
    [180, 'S', 'sud', 'south'],
    [225, 'SW', 'sud-vest', 'south-west'],
    [270, 'W', 'vest', 'west'],
    [315, 'NW', 'nord-vest', 'north-west'],
  ];

  it.each(cases)('bearing %i: direction and distance (1.2 km)', (bearing, code, ro, en) => {
    const position = around(bearing, 1200);
    const result = describePosition(position, [HUT], 'ro');
    expect(result.references).toHaveLength(1);
    expect(result.references[0]).toMatchObject({ name: 'Cabana X', direction: code, ele_m: 1500 });
    expect(Math.abs((result.references[0]?.distance_m ?? 0) - 1200)).toBeLessThan(5);
    expect(result.text).toBe(`La 1,2 km ${ro} de Cabana X (1500 m).`);
    expect(describePosition(position, [HUT], 'en').text).toBe(`1.2 km ${en} of Cabana X (1500 m).`);
  });

  it('uses the bearing from the landmark to the position, in 45 degree sectors', () => {
    expect(directionOf(22.4)).toBe('N');
    expect(directionOf(22.6)).toBe('NE');
    expect(directionOf(359)).toBe('N');
    expect(bearingDegrees({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(90, 3);
    expect(distanceMeters({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111_195, -2);
  });

  it('says "Lângă" / "Near" under 100 m', () => {
    const position = around(45, 60);
    expect(describePosition(position, [HUT], 'ro').text).toBe('Lângă Cabana X.');
    expect(describePosition(position, [HUT], 'en').text).toBe('Near Cabana X.');
    expect(describePosition(around(45, 140), [HUT], 'ro').text).toBe(
      'La 140 m nord-est de Cabana X (1500 m).',
    );
  });

  it('omits the altitude when it is missing', () => {
    const result = describePosition(around(0, 1200), [{ ...HUT, ele_m: null }], 'ro');
    expect(result.references[0]?.ele_m).toBeNull();
    expect(result.text).toBe('La 1,2 km nord de Cabana X.');
  });

  it('adds the second landmark only when it is within 5 km', () => {
    const position = around(0, 1000);
    const near: LandmarkPoi = {
      name: 'Vf. Y',
      category: 'peak',
      ...around(180, 3500),
      ele_m: 2100,
    };
    const far: LandmarkPoi = { name: 'Lacul Z', category: 'lake', ...around(180, 7000) };
    const withNear = describePosition(position, [far, near, HUT], 'ro');
    expect(withNear.references.map((r) => r.name)).toEqual(['Cabana X', 'Vf. Y']);
    expect(withNear.text).toBe(
      'La 1,0 km nord de Cabana X (1500 m). La 4,5 km nord de Vf. Y (2100 m).',
    );
    const onlyFar = describePosition(position, [HUT, far], 'ro');
    expect(onlyFar.references.map((r) => r.name)).toEqual(['Cabana X']);
  });

  it('ignores unnamed POIs and other categories; never invents landmarks', () => {
    const position = around(0, 500);
    const pois: LandmarkPoi[] = [
      { ...HUT, name: null },
      { ...HUT, name: '  ' },
      { ...HUT, name: 'Izvor', category: 'spring' },
    ];
    expect(describePosition(position, pois, 'ro')).toEqual({ references: [], text: '' });
    expect(describePosition(position, [], 'en')).toEqual({ references: [], text: '' });
  });
});

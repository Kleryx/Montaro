import { describe, expect, it } from 'vitest';

import { cumulativeDistances, elevationOf, haversine } from '../distance';

// Geodesic length on the WGS84 ellipsoid (pyproj), the way the API measures `length_m`.
const ROUTE = [
  [25.4, 45.4, 1200],
  [25.41, 45.41, 1300],
  [25.42, 45.4, 1250],
  [25.43, 45.39, 1400],
];
const API_LENGTH_M = 4078.45;

describe('cumulativeDistances', () => {
  it('începe de la 0 și crește', () => {
    const distances = cumulativeDistances(ROUTE);
    expect(distances[0]).toBe(0);
    expect(distances).toHaveLength(ROUTE.length);
    expect(distances.every((d, i) => i === 0 || d > (distances[i - 1] as number))).toBe(true);
  });

  it('diferă cu sub 0,5% de lungimea calculată de API', () => {
    const total = cumulativeDistances(ROUTE).at(-1) as number;
    expect(Math.abs(total - API_LENGTH_M) / API_LENGTH_M).toBeLessThan(0.005);
  });

  it('o rută goală sau cu un punct are lungimea 0', () => {
    expect(cumulativeDistances([])).toEqual([]);
    expect(cumulativeDistances([[25.4, 45.4]])).toEqual([0]);
  });
});

describe('haversine', () => {
  it('0,01° de latitudine sunt cam 1,11 km', () => {
    expect(haversine([25.4, 45.4], [25.4, 45.41])).toBeCloseTo(1111.95, 0);
  });
});

describe('elevationOf', () => {
  it('citește a treia coordonată; lipsa ei e necunoscută, nu 0', () => {
    expect(elevationOf([25.4, 45.4, 1200])).toBe(1200);
    expect(elevationOf([25.4, 45.4])).toBeNull();
    expect(elevationOf([25.4, 45.4, Number.NaN])).toBeNull();
  });
});

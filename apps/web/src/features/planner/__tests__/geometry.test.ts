import { describe, expect, it } from 'vitest';

import { formatCoordinates, markerLabel, parseCoordinates } from '../coords';
import { insertionIndex } from '../geometry';

describe('insertionIndex', () => {
  const line = [
    [25.0, 45.0],
    [25.1, 45.0],
    [25.2, 45.0],
    [25.3, 45.0],
    [25.4, 45.0],
  ];
  const waypoints = [
    [25.0, 45.0],
    [25.2, 45.0],
    [25.4, 45.0],
  ];

  it('dă poziția după secțiunea pe care e cursorul', () => {
    expect(insertionIndex(line, waypoints, [25.1, 45.01])).toBe(1);
    expect(insertionIndex(line, waypoints, [25.3, 45.01])).toBe(2);
  });

  it('cere cel puțin două puncte', () => {
    expect(insertionIndex(line, [[25.0, 45.0]], [25.1, 45])).toBeNull();
  });
});

describe('coordonate', () => {
  it('citește „lat, lon”', () => {
    expect(parseCoordinates('45.4012, 25.4563')).toEqual({ lat: 45.4012, lon: 25.4563 });
    expect(parseCoordinates(' 45.4 25.5 ')).toEqual({ lat: 45.4, lon: 25.5 });
  });

  it.each(['', '45.4', 'abc, def', '91, 25', '45, 181', '45.4, 25.5, 100', '45,4012, 25,4563'])(
    'refuză %j',
    (text) => {
      expect(parseCoordinates(text)).toBeNull();
    },
  );

  it('formatează și etichetează markerii', () => {
    expect(formatCoordinates({ lat: 45.4012, lon: 25.4563 })).toBe('45.40120, 25.45630');
    expect([0, 1, 2, 3].map((index) => markerLabel(index, 4))).toEqual(['A', '1', '2', 'B']);
    expect(markerLabel(0, 1)).toBe('A');
  });
});

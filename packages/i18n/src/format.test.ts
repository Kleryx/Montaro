import { describe, expect, it } from 'vitest';

import {
  formatDate,
  formatDistance,
  formatDuration,
  formatElevation,
  formatNumber,
  formatTime,
} from './format';

describe('formatDistance', () => {
  it.each([
    [850, 'ro', '850 m'],
    [999.4, 'ro', '999 m'],
    [12_400, 'ro', '12,4 km'],
    [12_400, 'en', '12.4 km'],
    [1_000, 'ro', '1,0 km'],
    [123_456, 'ro', '123 km'],
    [123_456, 'en', '123 km'],
  ] as const)('%s m în %s → %s', (meters, locale, expected) => {
    expect(formatDistance(meters, locale)).toBe(expected);
  });
});

describe('formatElevation', () => {
  it('folosește separatorul de mii al limbii', () => {
    expect(formatElevation(2505, 'ro')).toBe('2.505 m');
    expect(formatElevation(2505, 'en')).toBe('2,505 m');
    expect(formatElevation(860, 'ro')).toBe('860 m');
  });
});

describe('formatDuration', () => {
  it.each([
    [16_200, '4 h 30 min'],
    [2_700, '45 min'],
    [2_820, '45 min'],
    [10_800, '3 h'],
    [3_570, '1 h'],
  ])('%s s → %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('formatDate și formatTime', () => {
  const moment = '2026-12-06T14:42:00Z';
  it('dau data lungă și ora în format 24 h', () => {
    expect(formatDate(moment, 'ro')).toBe('6 decembrie 2026');
    expect(formatDate(moment, 'en')).toBe('6 December 2026');
    expect(formatTime(moment, 'ro')).toBe('16:42');
    expect(formatTime(moment, 'en')).toBe('16:42');
  });
});

describe('valorile necunoscute', () => {
  it('întorc null', () => {
    expect(formatDistance(null, 'ro')).toBeNull();
    expect(formatElevation(null, 'en')).toBeNull();
    expect(formatDuration(null)).toBeNull();
    expect(formatDate(null, 'ro')).toBeNull();
    expect(formatTime(null, 'ro')).toBeNull();
    expect(formatNumber(null, 'ro')).toBeNull();
  });

  it('0 rămâne 0, nu necunoscut', () => {
    expect(formatElevation(0, 'ro')).toBe('0 m');
    expect(formatDistance(0, 'ro')).toBe('0 m');
  });
});

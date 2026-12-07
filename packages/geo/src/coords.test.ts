import { describe, expect, it } from 'vitest';

import { formatDecimal, toDMS, toUTM, utmZone } from './coords';

// Reference values computed independently with pyproj (EPSG:326xx).
const OMU = { lat: 45.4458, lon: 25.4567 };
const WEST = { lat: 45.4, lon: 23.9999 };
const EAST = { lat: 45.4, lon: 24.0001 };

describe('formatDecimal', () => {
  it('uses 6 decimals', () => {
    expect(formatDecimal(OMU)).toBe('45.445800, 25.456700');
    expect(formatDecimal({ lat: 45.4, lon: 25 })).toBe('45.400000, 25.000000');
    expect(formatDecimal({ lat: -1.5, lon: -2.25 })).toBe('-1.500000, -2.250000');
  });
});

describe('toDMS', () => {
  it('formats a point in Bucegi', () => {
    expect(toDMS(OMU)).toBe('45°26′45″ N, 25°27′24″ E');
  });
  it('pads minutes and seconds', () => {
    expect(toDMS({ lat: 45 + 24 / 60 + 4 / 3600, lon: 25 + 27 / 60 + 23 / 3600 })).toBe(
      '45°24′04″ N, 25°27′23″ E',
    );
  });
  it('carries rounding into minutes and degrees', () => {
    expect(toDMS({ lat: 45.99999999, lon: 25.99999999 })).toBe('46°00′00″ N, 26°00′00″ E');
  });
  it('uses S and W for negative values', () => {
    expect(toDMS({ lat: -10.5, lon: -20.25 })).toBe('10°30′00″ S, 20°15′00″ W');
  });
});

describe('toUTM', () => {
  it('uses zone 35 east of 24°E', () => {
    expect(toUTM(OMU)).toBe('35 N 379311 E 5033633 N');
    expect(toUTM(EAST)).toBe('35 N 265214 E 5031765 N');
  });
  it('uses zone 34 west of 24°E', () => {
    expect(toUTM(WEST)).toBe('34 N 734786 E 5031765 N');
    expect(toUTM({ lat: 45.4, lon: 23.5 })).toBe('34 N 695662 E 5030427 N');
  });
  it('picks the zone from the longitude', () => {
    expect(utmZone(23.9999)).toBe(34);
    expect(utmZone(24)).toBe(35);
    expect(utmZone(29.99)).toBe(35);
  });
});

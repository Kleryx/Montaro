import { describe, expect, it } from 'vitest';

import {
  buildGeometry,
  draftFromGeometry,
  insideArea,
  leavesArea,
  type Position,
  selfIntersects,
} from '../geometry';

const SQUARE: Position[] = [
  [25, 46],
  [26, 46],
  [26, 47],
  [25, 47],
];

describe('geometrie', () => {
  it('construiește punct, linie și poligon GeoJSON', () => {
    expect(buildGeometry('point', [[25, 46]])).toEqual({ type: 'Point', coordinates: [25, 46] });
    expect(buildGeometry('line', SQUARE.slice(0, 2))).toEqual({
      type: 'LineString',
      coordinates: [
        [25, 46],
        [26, 46],
      ],
    });
    expect(buildGeometry('polygon', SQUARE)).toEqual({
      type: 'Polygon',
      coordinates: [
        [
          [25, 46],
          [26, 46],
          [26, 47],
          [25, 47],
          [25, 46],
        ],
      ],
    });
  });

  it('refuză desenele incomplete sau degenerate', () => {
    expect(buildGeometry('point', [])).toBeNull();
    expect(buildGeometry('line', [[25, 46]])).toBeNull();
    expect(
      buildGeometry('line', [
        [25, 46],
        [25, 46],
      ]),
    ).toBeNull();
    expect(buildGeometry('polygon', SQUARE.slice(0, 2))).toBeNull();
    expect(
      buildGeometry('polygon', [
        [25, 46],
        [26, 47],
        [27, 48],
      ]),
    ).toBeNull();
  });

  it('recunoaște poligonul care se intersectează singur', () => {
    expect(selfIntersects(SQUARE)).toBe(false);
    expect(
      selfIntersects([
        [25, 46],
        [26, 47],
        [26, 46],
        [25, 47],
      ]),
    ).toBe(true);
  });

  it('redă o geometrie salvată ca desen, sau null pentru forme neacceptate', () => {
    const polygon = buildGeometry('polygon', SQUARE);
    expect(polygon && draftFromGeometry(polygon)).toEqual({ mode: 'polygon', points: SQUARE });
    expect(draftFromGeometry({ type: 'MultiPoint', coordinates: [[25, 46]] })).toBeNull();
  });

  it('verifică dacă desenul iese din arie', () => {
    const area = {
      type: 'Polygon',
      coordinates: [
        [
          [24, 45],
          [24, 48],
          [27, 48],
          [27, 45],
          [24, 45],
        ],
      ],
    };
    expect(insideArea([25, 46], area)).toBe(true);
    expect(insideArea([28, 46], area)).toBe(false);
    expect(leavesArea({ type: 'Point', coordinates: [25, 46] }, area)).toBe(false);
    expect(
      leavesArea(
        {
          type: 'LineString',
          coordinates: [
            [25, 46],
            [29, 46],
          ],
        },
        area,
      ),
    ).toBe(true);
  });
});

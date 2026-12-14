import { markingLabelExpression } from '@montaro/geo';
import type { ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec';

import { MARKING_COLORS } from './themes';
import type { MapLocale } from './types';

type Expression = ExpressionSpecification;

/** Lățimea liniei traseului: 2 px la zoom 10, 3,5 la 13, 6 la 16. */
export const TRAIL_WIDTH_STOPS: readonly (readonly [number, number])[] = [
  [10, 2],
  [13, 3.5],
  [16, 6],
];

/** `scale` înmulțește lățimea de bază (tema „sun”: 1,5); `extra` se adaugă după, pentru contur. */
export function trailWidth(extra = 0, scale = 1): Expression {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    ...TRAIL_WIDTH_STOPS.flatMap(([zoom, width]) => [zoom, width * scale + extra]),
  ] as Expression;
}

/** `(offset_index − (offset_count − 1)/2) × (lățime + 1)`, cu lățimea de la zoomul curent. */
export function trailOffset(scale = 1): Expression {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    ...TRAIL_WIDTH_STOPS.flatMap(([zoom, width]) => [
      zoom,
      [
        '*',
        [
          '-',
          ['coalesce', ['get', 'offset_index'], 0],
          ['/', ['-', ['coalesce', ['get', 'offset_count'], 1], 1], 2],
        ],
        width * scale + 1,
      ],
    ]),
  ] as Expression;
}

/** How many marking symbols stand in one row; more trails on a way get more rows. */
const MARKING_ROW = 6;
/** The most trails a way is laid out for; past it the extra symbols share the last place. */
const MAX_MARKINGS = 24;
/** Distance between the centres of two marking symbols (the drawings are 22 px): they never touch. */
const MARKING_STEP_PX = 24;

/** The [x, y] place of symbol `i` of `n` in a grid of rows of `MARKING_ROW`, centred on the line. */
function markingPlace(i: number, n: number): [number, number] {
  const rows = Math.ceil(n / MARKING_ROW);
  const row = Math.floor(i / MARKING_ROW);
  const inRow = Math.min(MARKING_ROW, n - row * MARKING_ROW);
  const column = i % MARKING_ROW;
  return [
    (column - (inRow - 1) / 2) * MARKING_STEP_PX,
    (row - (rows - 1) / 2) * MARKING_STEP_PX,
  ];
}

/**
 * Where the marking symbol of one trail sits on a common stretch (#1085, #1086): all the trails of
 * a way share one line, and their symbols stand side by side, centred on it, in the order of
 * `offset_index`, in rows of six when there are many, so no symbol is drawn over another and
 * every marking of the path can be read. A way with one trail: no offset.
 */
export function markingOffset(): Expression {
  const count: Expression = ['min', ['to-number', ['get', 'offset_count'], 1], MAX_MARKINGS];
  const index: Expression = ['min', ['to-number', ['get', 'offset_index'], 0], MAX_MARKINGS - 1];
  const cases: unknown[] = [];
  for (let n = 2; n <= MAX_MARKINGS; n += 1) {
    const positions: unknown[] = [];
    for (let i = 0; i < n; i += 1) positions.push(i, ['literal', markingPlace(i, n)]);
    cases.push(n, ['match', index, ...positions, ['literal', markingPlace(n - 1, n)]]);
  }
  return ['match', count, ...cases, ['literal', [0, 0]]] as Expression;
}

export function trailColor(): Expression {
  return [
    'match',
    ['get', 'marking_color'],
    'red',
    MARKING_COLORS.red,
    'blue',
    MARKING_COLORS.blue,
    'yellow',
    MARKING_COLORS.yellow,
    MARKING_COLORS.other,
  ];
}

/** Culoare cunoscută (roșu, albastru, galben): linie plină; altfel linie întreruptă. */
export const KNOWN_COLOR: Expression = [
  'in',
  ['get', 'marking_color'],
  ['literal', ['red', 'blue', 'yellow']],
];
export const IS_ALTERNATIVE: Expression = ['==', ['get', 'role'], 'alternative'];

/** `marking-<formă>-<culoare>`, sau `marking-unknown` când forma ori culoarea nu se știu. */
export function markingIcon(): Expression {
  return [
    'case',
    [
      'any',
      ['!', ['has', 'marking_shape']],
      ['==', ['get', 'marking_shape'], 'unknown'],
      ['!', ['has', 'marking_color']],
      ['==', ['get', 'marking_color'], 'unknown'],
    ],
    'marking-unknown',
    ['concat', 'marking-', ['get', 'marking_shape'], '-', ['get', 'marking_color']],
  ];
}

/** Numele traseului, apoi marcajul pe rândul următor (expresia din #34). */
export function trailLabel(locale: MapLocale): Expression {
  const marking = markingLabelExpression(locale) as Expression;
  return ['case', ['has', 'name'], ['concat', ['get', 'name'], '\n', marking], marking];
}

export function localizedName(locale: MapLocale): Expression {
  return locale === 'ro'
    ? ['coalesce', ['get', 'name:ro'], ['get', 'name']]
    : ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']];
}

/** Punctele de interes, fără vârfuri: doar numele. */
export function poiLabel(locale: MapLocale): Expression {
  return localizedName(locale);
}

/**
 * Vârfuri: numele, iar dedesubt altitudinea, mai mică („Moșu” / „2302 m”). Fără nume rămâne doar altitudinea;
 * fără altitudine, doar numele.
 */
export function peakLabel(locale: MapLocale): Expression {
  const name = localizedName(locale);
  const ele: Expression = ['concat', ['to-string', ['get', 'ele_m']], ' m'];
  return [
    'case',
    ['all', ['has', 'ele_m'], ['!', ['has', 'name']]],
    ['format', ele, { 'font-scale': 0.85 }],
    ['has', 'ele_m'],
    ['format', name, {}, '\n', {}, ele, { 'font-scale': 0.85 }],
    ['format', name, {}],
  ];
}

import { expression } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import {
  type Marking,
  MARKING_COLORS,
  MARKING_SHAPES,
  type MarkingColor,
  type MarkingShape,
  markingLabel,
  markingLabelExpression,
} from './marking';

const RO: Record<MarkingShape, Record<MarkingColor, string>> = {
  stripe: {
    red: 'bandă roșie',
    blue: 'bandă albastră',
    yellow: 'bandă galbenă',
    other: 'bandă de altă culoare',
    unknown: 'bandă (culoare necunoscută)',
  },
  cross: {
    red: 'cruce roșie',
    blue: 'cruce albastră',
    yellow: 'cruce galbenă',
    other: 'cruce de altă culoare',
    unknown: 'cruce (culoare necunoscută)',
  },
  triangle: {
    red: 'triunghi roșu',
    blue: 'triunghi albastru',
    yellow: 'triunghi galben',
    other: 'triunghi de altă culoare',
    unknown: 'triunghi (culoare necunoscută)',
  },
  dot: {
    red: 'punct roșu',
    blue: 'punct albastru',
    yellow: 'punct galben',
    other: 'punct de altă culoare',
    unknown: 'punct (culoare necunoscută)',
  },
  unknown: {
    red: 'marcaj roșu',
    blue: 'marcaj albastru',
    yellow: 'marcaj galben',
    other: 'marcaj de altă culoare',
    unknown: 'marcaj necunoscut',
  },
};

const EN: Record<MarkingShape, Record<MarkingColor, string>> = {
  stripe: {
    red: 'red stripe',
    blue: 'blue stripe',
    yellow: 'yellow stripe',
    other: 'stripe (other colour)',
    unknown: 'stripe (unknown colour)',
  },
  cross: {
    red: 'red cross',
    blue: 'blue cross',
    yellow: 'yellow cross',
    other: 'cross (other colour)',
    unknown: 'cross (unknown colour)',
  },
  triangle: {
    red: 'red triangle',
    blue: 'blue triangle',
    yellow: 'yellow triangle',
    other: 'triangle (other colour)',
    unknown: 'triangle (unknown colour)',
  },
  dot: {
    red: 'red dot',
    blue: 'blue dot',
    yellow: 'yellow dot',
    other: 'dot (other colour)',
    unknown: 'dot (unknown colour)',
  },
  unknown: {
    red: 'red marking',
    blue: 'blue marking',
    yellow: 'yellow marking',
    other: 'marking (other colour)',
    unknown: 'unknown marking',
  },
};

const combos: [MarkingShape, MarkingColor][] = MARKING_SHAPES.flatMap((s) =>
  MARKING_COLORS.map((c): [MarkingShape, MarkingColor] => [s, c]),
);

describe('markingLabel', () => {
  it.each(combos)('%s / %s în ro și en', (shape, color) => {
    expect(markingLabel({ shape, color }, 'ro')).toBe(RO[shape][color]);
    expect(markingLabel({ shape, color }, 'en')).toBe(EN[shape][color]);
  });

  it('null înseamnă fără informații', () => {
    expect(markingLabel(null, 'ro')).toBe('fără informații despre marcaj');
    expect(markingLabel(null, 'en')).toBe('no marking information');
  });
});

describe('markingLabelExpression', () => {
  function evaluate(locale: 'ro' | 'en', properties: Record<string, string>): unknown {
    const compiled = expression.createExpression(
      markingLabelExpression(locale),
      'layers[0].layout.text-field',
      {
        type: 'string',
        'property-type': 'data-driven',
        expression: { interpolated: false, parameters: ['zoom', 'feature'] },
      } as never,
    );
    if (compiled.result !== 'success') throw new Error(JSON.stringify(compiled.value));
    return compiled.value.evaluate({ zoom: 10 }, { type: 'LineString', properties } as never);
  }

  it.each(combos)('dă același text ca funcția pentru %s / %s', (shape, color) => {
    for (const locale of ['ro', 'en'] as const) {
      const marking: Marking = { shape, color };
      expect(evaluate(locale, { marking_shape: shape, marking_color: color })).toBe(
        markingLabel(marking, locale),
      );
    }
  });

  it('fără proprietăți dă textul pentru lipsa informațiilor', () => {
    expect(evaluate('ro', {})).toBe('fără informații despre marcaj');
    expect(evaluate('en', {})).toBe('no marking information');
  });
});

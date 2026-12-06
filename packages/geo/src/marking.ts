/** Romanian trail markings: shape + colour, and how to say them (ro/en). */

export type MarkingShape = 'stripe' | 'cross' | 'triangle' | 'dot' | 'unknown';
export type MarkingColor = 'red' | 'blue' | 'yellow' | 'other' | 'unknown';
export type MarkingLocale = 'ro' | 'en';

export interface Marking {
  shape: MarkingShape;
  color: MarkingColor;
}

export const MARKING_SHAPES: readonly MarkingShape[] = [
  'stripe',
  'cross',
  'triangle',
  'dot',
  'unknown',
];
export const MARKING_COLORS: readonly MarkingColor[] = [
  'red',
  'blue',
  'yellow',
  'other',
  'unknown',
];

type KnownColor = 'red' | 'blue' | 'yellow';

// Romanian adjectives agree with the noun: bandă/cruce are feminine, triunghi/punct take the
// masculine form, and "marcaj" (neuter) takes the masculine singular too.
const RO_NOUN: Record<Exclude<MarkingShape, 'unknown'>, { noun: string; feminine: boolean }> = {
  stripe: { noun: 'bandă', feminine: true },
  cross: { noun: 'cruce', feminine: true },
  triangle: { noun: 'triunghi', feminine: false },
  dot: { noun: 'punct', feminine: false },
};
const RO_COLOR: Record<KnownColor, { feminine: string; masculine: string }> = {
  red: { feminine: 'roșie', masculine: 'roșu' },
  blue: { feminine: 'albastră', masculine: 'albastru' },
  yellow: { feminine: 'galbenă', masculine: 'galben' },
};
const EN_NOUN: Record<Exclude<MarkingShape, 'unknown'>, string> = {
  stripe: 'stripe',
  cross: 'cross',
  triangle: 'triangle',
  dot: 'dot',
};

function isKnownColor(color: MarkingColor): color is KnownColor {
  return color === 'red' || color === 'blue' || color === 'yellow';
}

export function markingLabel(marking: Marking | null, locale: MarkingLocale): string {
  if (marking === null)
    return locale === 'ro' ? 'fără informații despre marcaj' : 'no marking information';
  const { shape, color } = marking;
  if (locale === 'ro') {
    if (shape === 'unknown') {
      if (isKnownColor(color)) return `marcaj ${RO_COLOR[color].masculine}`;
      return color === 'other' ? 'marcaj de altă culoare' : 'marcaj necunoscut';
    }
    const { noun, feminine } = RO_NOUN[shape];
    if (isKnownColor(color))
      return `${noun} ${feminine ? RO_COLOR[color].feminine : RO_COLOR[color].masculine}`;
    return color === 'other' ? `${noun} de altă culoare` : `${noun} (culoare necunoscută)`;
  }
  if (shape === 'unknown') {
    if (isKnownColor(color)) return `${color} marking`;
    return color === 'other' ? 'marking (other colour)' : 'unknown marking';
  }
  if (isKnownColor(color)) return `${color} ${EN_NOUN[shape]}`;
  return color === 'other'
    ? `${EN_NOUN[shape]} (other colour)`
    : `${EN_NOUN[shape]} (unknown colour)`;
}

/**
 * MapLibre expression giving the same text as `markingLabel` from the feature properties
 * `marking_shape` and `marking_color`; a feature without `marking_shape` has no marking information.
 */
export function markingLabelExpression(locale: MarkingLocale): unknown[] {
  const byColor = (shape: MarkingShape): unknown[] => [
    'match',
    ['get', 'marking_color'],
    ...MARKING_COLORS.filter((c) => c !== 'unknown').flatMap((color) => [
      color,
      markingLabel({ shape, color }, locale),
    ]),
    markingLabel({ shape, color: 'unknown' }, locale),
  ];
  return [
    'case',
    ['!', ['has', 'marking_shape']],
    markingLabel(null, locale),
    [
      'match',
      ['get', 'marking_shape'],
      ...MARKING_SHAPES.filter((s) => s !== 'unknown').flatMap((shape) => [shape, byColor(shape)]),
      byColor('unknown'),
    ],
  ];
}

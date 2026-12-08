import type { ExpressionSpecification, LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/**
 * Acoperirea de semnal mobil: hexagoane H3 (rezoluția 8) agregate din eșantioanele comunității
 * (`GET /api/v1/tiles/signal`, stratul `signal_cells`). Tile-urile conțin doar celule cu cel
 * puțin 5 utilizatori distincți. Harta e orientativă; nu promite semnal.
 *
 * Clasele nu se disting doar prin culoare: fiecare are alt model de contur (punctat, întrerupt,
 * continuu) și legenda îl spune în cuvinte.
 */
export const group = 'signal';

export type SignalClass = 'low' | 'medium' | 'high';

/** Pragurile din issue: sub 25%, 25–75%, peste 75% din eșantioane cu 3G sau mai bun. */
export const SIGNAL_THRESHOLDS = { low: 25, high: 75 } as const;

export const SIGNAL_COLORS: Record<SignalClass, string> = {
  low: '#C2410C',
  medium: '#CA8A04',
  high: '#15803D',
};

/** Modelul conturului pe clasă (`line-dasharray`); `null` înseamnă linie continuă. */
export const SIGNAL_PATTERNS: Record<SignalClass, number[] | null> = {
  low: [1, 2],
  medium: [4, 2],
  high: null,
};

const SOURCE = { source: 'signal', 'source-layer': 'signal_cells' } as const;
const SHARE: ExpressionSpecification = ['get', 'has_data_share'];
const T = SIGNAL_THRESHOLDS;

const FILTERS: Record<SignalClass, ExpressionSpecification> = {
  low: ['<', SHARE, T.low],
  medium: ['all', ['>=', SHARE, T.low], ['<=', SHARE, T.high]],
  high: ['>', SHARE, T.high],
};

const CLASSES: SignalClass[] = ['low', 'medium', 'high'];

export const layers: LayerSpecification[] = [
  {
    id: 'signal-fill',
    type: 'fill',
    ...SOURCE,
    minzoom: 8,
    layout: { visibility: 'none' },
    paint: {
      'fill-color': [
        'case',
        FILTERS.low,
        SIGNAL_COLORS.low,
        FILTERS.medium,
        SIGNAL_COLORS.medium,
        SIGNAL_COLORS.high,
      ] as unknown as ExpressionSpecification,
      'fill-opacity': 0.35,
    },
    metadata: { [GROUP_METADATA_KEY]: group },
  },
  ...CLASSES.map((cls): LayerSpecification => ({
    id: `signal-outline-${cls}`,
    type: 'line',
    ...SOURCE,
    minzoom: 8,
    filter: FILTERS[cls],
    layout: { visibility: 'none' },
    paint: {
      'line-color': SIGNAL_COLORS[cls],
      'line-width': 2,
      ...(SIGNAL_PATTERNS[cls] ? { 'line-dasharray': SIGNAL_PATTERNS[cls] } : {}),
    },
    metadata: { [GROUP_METADATA_KEY]: group },
  })),
];

export const legend: LegendEntry[] = [
  { color: SIGNAL_COLORS.low, labelKey: 'map-signal.classes.low' },
  { color: SIGNAL_COLORS.medium, labelKey: 'map-signal.classes.medium' },
  { color: SIGNAL_COLORS.high, labelKey: 'map-signal.classes.high' },
  { labelKey: 'map-signal.disclaimer' },
];

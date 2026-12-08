import type { FilterSpecification, LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import { GROUP_METADATA_KEY } from '../groups';
import type { LegendEntry } from '../types';

/**
 * Alertele oficiale active (`GET /api/v1/alerts`, tile-urile stratului `alerts`). Gravitatea se
 * deosebește prin model (grosimea conturului, hașură, mărimea și semnul punctului), nu doar prin culoare.
 */
export const group = 'alerts';

/** Culorile gravității; aceleași în toate temele, cu contrast bun pe hartă. */
export const ALERT_COLORS = {
  info: '#1E5BB8',
  warning: '#B26A00',
  critical: '#B3261E',
} as const;

const SOURCE = { source: 'alerts', 'source-layer': 'alerts' } as const;
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

type Layer = LayerSpecification;

function tag<T extends Layer>(layer: T): T {
  return {
    ...layer,
    metadata: {
      ...(layer.metadata as Record<string, unknown> | undefined),
      [GROUP_METADATA_KEY]: group,
    },
  };
}

function bySeverity<T extends string | number>(info: T, warning: T, critical: T) {
  return [
    'match',
    ['get', 'severity'],
    'critical',
    critical,
    'warning',
    warning,
    info,
  ] as unknown as T;
}

const COLOR = bySeverity<string>(ALERT_COLORS.info, ALERT_COLORS.warning, ALERT_COLORS.critical);
const IS_POLYGON: FilterSpecification = ['==', ['geometry-type'], 'Polygon'];
const IS_LINE: FilterSpecification = ['==', ['geometry-type'], 'LineString'];
const IS_POINT: FilterSpecification = ['==', ['geometry-type'], 'Point'];

export const layers: LayerSpecification[] = [
  tag({
    id: 'alerts-fill',
    type: 'fill',
    ...SOURCE,
    filter: IS_POLYGON,
    paint: { 'fill-color': COLOR, 'fill-opacity': bySeverity(0.12, 0.2, 0.3) },
  }),
  // Hașura: o bandă întreruptă în interiorul conturului, doar pentru alertele critice.
  tag({
    id: 'alerts-hatch',
    type: 'line',
    ...SOURCE,
    filter: ['all', IS_POLYGON, ['==', ['get', 'severity'], 'critical']],
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': ALERT_COLORS.critical,
      'line-width': 10,
      'line-offset': -5,
      'line-opacity': 0.55,
      'line-dasharray': [0.4, 0.8],
    },
  }),
  tag({
    id: 'alerts-outline',
    type: 'line',
    ...SOURCE,
    filter: IS_POLYGON,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': COLOR, 'line-width': bySeverity(1.5, 2.5, 4.5) },
  }),
  tag({
    id: 'alerts-lines',
    type: 'line',
    ...SOURCE,
    filter: IS_LINE,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': COLOR,
      'line-width': bySeverity(2, 3, 5),
      'line-dasharray': [2, 1.5],
    },
  }),
  tag({
    id: 'alerts-points',
    type: 'circle',
    ...SOURCE,
    filter: IS_POINT,
    paint: {
      'circle-color': COLOR,
      'circle-radius': bySeverity(8, 10, 13),
      'circle-stroke-color': '#FFFFFF',
      'circle-stroke-width': bySeverity(1.5, 2, 3),
    },
  }),
  // Semnul din punct: „i” informare, „!” atenționare, „!!” critic.
  tag({
    id: 'alerts-point-icons',
    type: 'symbol',
    ...SOURCE,
    filter: IS_POINT,
    layout: {
      'text-field': bySeverity('i', '!', '!!'),
      'text-font': FONT_BOLD,
      'text-size': bySeverity(12, 14, 15),
      'text-allow-overlap': true,
    },
    paint: { 'text-color': '#FFFFFF' },
  }),
  tag({
    id: 'alerts-labels',
    type: 'symbol',
    ...SOURCE,
    minzoom: 12,
    layout: {
      'text-field': ['get', 'title_ro'],
      'text-font': FONT,
      'text-size': 12,
      'text-max-width': 10,
      'text-anchor': 'top',
      'text-offset': [0, 1.2],
      'text-optional': true,
    },
    paint: {
      'text-color': '#101915',
      'text-halo-color': '#FFFFFF',
      'text-halo-width': 1.5,
    },
  }),
];

export const legend: LegendEntry[] = [
  { color: ALERT_COLORS.critical, labelKey: 'alerts.legend.critical' },
  { color: ALERT_COLORS.warning, labelKey: 'alerts.legend.warning' },
  { color: ALERT_COLORS.info, labelKey: 'alerts.legend.info' },
  { labelKey: 'alerts.legend.note' },
];

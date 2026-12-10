'use client';

import type { LegendEntry } from '@montaro/map-style';
import { useQuery } from '@tanstack/react-query';
import type { GeoJSONSource } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';
import { z } from 'zod';

import { useMap, useMapLayer } from '@/features/map';
import { apiFetch } from '@/lib/api';

/** Group of the layer: its switch is in the layers panel, off until the user turns it on. */
export const TRAIL_HEAT_GROUP = 'trail_heat';
const SOURCE_ID = 'trail-heat';
const LINE_ID = 'trail-heat-line';

/** Sequential, one hue; the width grows too, so the level is not told by colour alone. */
export const TRAIL_HEAT_COLORS = { low: '#C7B8EA', medium: '#8E6BD1', high: '#4B2A9B' } as const;
const WIDTHS = { low: 4, medium: 7, high: 10 } as const;

/** The levels and the source note, for the legend (`labelKey` = `<namespace>.<key>`). */
export const TRAIL_HEAT_LEGEND: LegendEntry[] = [
  { color: TRAIL_HEAT_COLORS.low, labelKey: 'map-layers.trailHeat.legend.low' },
  { color: TRAIL_HEAT_COLORS.medium, labelKey: 'map-layers.trailHeat.legend.medium' },
  { color: TRAIL_HEAT_COLORS.high, labelKey: 'map-layers.trailHeat.legend.high' },
  { labelKey: 'map-layers.trailHeat.legend.source' },
];

const layerSchema = z.object({
  min_users: z.number(),
  computed_at: z.string().nullable(),
  items: z.array(
    z.object({
      level: z.enum(['low', 'medium', 'high']),
      geometry: z.record(z.string(), z.unknown()),
    }),
  ),
});

/** The GeoJSON this layer draws (MapLibre reads it as plain JSON). */
interface FeatureCollection {
  type: 'FeatureCollection';
  features: { type: 'Feature'; geometry: unknown; properties: Record<string, unknown> }[];
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * Most walked trails (#717): trail segments coloured by how many people walked them, from the
 * anonymous activities of users who agreed. Only segments over the anonymity threshold exist; a
 * segment that is not drawn means "not enough data", never "nobody walks here".
 */
export function TrailHeatLayer({ enabled }: { enabled: boolean }) {
  const t = useTranslations('map-layers');
  const { map, styleVersion } = useMap();

  const query = useQuery({
    queryKey: ['trail-heat-map'],
    queryFn: ({ signal }) => apiFetch('/api/v1/trail-heat', { schema: layerSchema, signal }),
    enabled,
    staleTime: 60 * 60 * 1000,
  });

  const data = useMemo<FeatureCollection>(() => {
    if (!query.data) return EMPTY;
    return {
      type: 'FeatureCollection',
      features: query.data.items.map((item) => ({
        type: 'Feature',
        geometry: item.geometry,
        properties: { level: item.level },
      })),
    };
  }, [query.data]);

  useMapLayer({
    id: SOURCE_ID,
    source: { type: 'geojson', data: EMPTY as never },
    group: TRAIL_HEAT_GROUP,
    beforeId: 'trails-casing',
    layers: [
      {
        id: LINE_ID,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'match',
            ['get', 'level'],
            'low', TRAIL_HEAT_COLORS.low,
            'medium', TRAIL_HEAT_COLORS.medium,
            TRAIL_HEAT_COLORS.high,
          ] as never, // prettier-ignore
          'line-width': [
            'match',
            ['get', 'level'],
            'low', WIDTHS.low,
            'medium', WIDTHS.medium,
            WIDTHS.high,
          ] as never, // prettier-ignore
          'line-opacity': 0.75,
        },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(data as never);
  }, [map, styleVersion, data]);

  if (enabled && query.isError) {
    return (
      <p
        role="alert"
        className="fixed bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised md:w-80"
      >
        {t('trailHeat.loadFailed')}
      </p>
    );
  }
  if (enabled && query.data && query.data.computed_at === null) {
    return (
      <p
        role="status"
        className="fixed bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised md:w-80"
      >
        {t('trailHeat.unknown', { min: query.data.min_users })}
      </p>
    );
  }
  return null;
}

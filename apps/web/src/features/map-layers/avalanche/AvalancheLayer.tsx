'use client';

import type { LegendEntry } from '@montaro/map-style';
import { useQuery } from '@tanstack/react-query';
import type { GeoJSONSource, MapGeoJSONFeature } from 'maplibre-gl';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';

import { useMap, useMapClick, useMapLayer } from '@/features/map';
import { BulletinCard } from '@/features/trail-avalanche/TrailAvalanche';
import { bulletinSchema, type Bulletin } from '@/features/trail-avalanche/api';
import { apiFetch } from '@/lib/api';

/** Group of the layers: shown only on the winter map (`useLayerChoices`). */
export const AVALANCHE_GROUP = 'avalanche';
const SOURCE_ID = 'avalanche-areas';
const FILL_ID = 'avalanche-areas-fill';
const LINE_ID = 'avalanche-areas-line';

/**
 * Colours of the European avalanche danger scale (1 low … 5 very high), as the official bulletins
 * use them. The level drawn is the higher of the two (below and above the threshold).
 */
const LEVEL_COLORS = ['#CCFF66', '#FFFF00', '#FF9900', '#FF0000', '#7A0000'] as const;

/** The danger levels and the source note, for the legend of the winter map. */
export const AVALANCHE_LEGEND: LegendEntry[] = [
  ...LEVEL_COLORS.map((color, index) => ({ color, labelKey: `avalanche.scale.${index + 1}` })),
  { labelKey: 'map-layers.avalanche.legendNote' },
];

const mapSchema = z.object({
  items: z.array(
    z.object({
      area_name: z.string().nullable(),
      geometry: z.record(z.string(), z.unknown()),
      bulletin: bulletinSchema,
    }),
  ),
});

/** The GeoJSON this layer draws (MapLibre reads it as plain JSON). */
interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    id?: number;
    geometry: unknown;
    properties: Record<string, unknown>;
  }[];
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * The official avalanche bulletins on the winter map (#712): each area with an active bulletin,
 * coloured by its level, and the bulletin (source, date) on click. Only relays the official source;
 * with no active bulletin nothing is drawn.
 */
export function AvalancheLayer({ enabled }: { enabled: boolean }) {
  const t = useTranslations('map-layers');
  const locale = useLocale();
  const { map, styleVersion } = useMap();
  const [selected, setSelected] = useState<{ name: string | null; bulletin: Bulletin } | null>(
    null,
  );

  const query = useQuery({
    queryKey: ['avalanche-map', locale],
    queryFn: ({ signal }) =>
      apiFetch(`/api/v1/avalanche/map?${new URLSearchParams({ locale }).toString()}`, {
        schema: mapSchema,
        signal,
      }),
    enabled,
    staleTime: 10 * 60 * 1000,
  });

  const data = useMemo<FeatureCollection>(() => {
    if (!query.data) return EMPTY;
    return {
      type: 'FeatureCollection',
      features: query.data.items.map((item, index) => ({
        type: 'Feature',
        id: index,
        geometry: item.geometry,
        properties: {
          index,
          level: Math.max(item.bulletin.level_below, item.bulletin.level_above),
        },
      })),
    };
  }, [query.data]);

  const color = [
    'match',
    ['get', 'level'],
    1, LEVEL_COLORS[0],
    2, LEVEL_COLORS[1],
    3, LEVEL_COLORS[2],
    4, LEVEL_COLORS[3],
    LEVEL_COLORS[4],
  ] as never; // prettier-ignore

  useMapLayer({
    id: SOURCE_ID,
    source: { type: 'geojson', data: EMPTY as never },
    group: AVALANCHE_GROUP,
    beforeId: 'trails-casing',
    layers: [
      { id: FILL_ID, type: 'fill', paint: { 'fill-color': color, 'fill-opacity': 0.28 } },
      { id: LINE_ID, type: 'line', paint: { 'line-color': color, 'line-width': 2 } },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(data as never);
  }, [map, styleVersion, data]);

  useMapClick([FILL_ID], (event) => {
    const feature = event.features?.[0] as MapGeoJSONFeature | undefined;
    const index = feature?.properties?.index;
    const item = typeof index === 'number' ? query.data?.items[index] : undefined;
    if (item) setSelected({ name: item.area_name, bulletin: item.bulletin });
  });

  useEffect(() => {
    if (!enabled) setSelected(null);
  }, [enabled]);

  if (!enabled) return null;
  if (query.isError) {
    return (
      <p
        role="alert"
        className="fixed bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised md:w-80"
      >
        {t('avalanche.loadFailed')}
      </p>
    );
  }
  if (!selected) return null;
  return (
    <section
      aria-label={t('avalanche.selected')}
      className="fixed bottom-4 left-4 z-40 flex max-h-[60dvh] w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto rounded-control bg-surface p-3 text-text shadow-raised md:w-80"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{selected.name ?? t('avalanche.unnamedArea')}</h3>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="min-h-11 px-2 text-sm underline underline-offset-4"
        >
          {t('avalanche.close')}
        </button>
      </div>
      <BulletinCard bulletin={selected.bulletin} />
    </section>
  );
}

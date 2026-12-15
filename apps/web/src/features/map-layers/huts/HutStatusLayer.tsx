'use client';

import { useQuery } from '@tanstack/react-query';
import type { GeoJSONSource, MapGeoJSONFeature } from 'maplibre-gl';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';

import { hutProgramSchema } from '@/features/hut-status/api';
import { HutProgramDetails } from '@/features/hut-status/HutProgram';
import { RefugeNotice } from '@/features/hut-status/RefugeNotice';
import { Link } from '@/i18n/navigation';
import { useMap, useMapClick, useMapHover, useMapLayer } from '@/features/map';
import { fetchPlace, placeKey } from '@/features/places/client';
import { apiFetch } from '@/lib/api';

/** The points of interest layer of the style; huts are drawn by this layer instead (#715). */
const POI_LAYER = 'pois';
/** The style's own filter on the points layer: peaks are drawn by the `peaks` layer (`@montaro/map-style`). */
const NOT_A_PEAK = ['!=', ['get', 'category'], 'peak'];
const SOURCE_ID = 'hut-status';
const ICON_ID = 'hut-status-icons';
const BADGE_ID = 'hut-status-badge';
/** Same zoom as the points of interest. */
const MIN_ZOOM = 11;
/**
 * The badge sits on the bottom-right corner of the hut icon, in screen pixels, so it stays there
 * when the map is rotated or tilted (#1024). Positive y is down on the screen.
 */
const BADGE_OFFSET: [number, number] = [11, 8];
/**
 * The name stays this far from the icon's centre, past the badge, so the badge never covers it
 * (#1024); in ems of 12 px. Below the icon first; when another marker is there (the map turned),
 * above it or beside it, so the name is still read instead of hidden.
 */
const LABEL_DISTANCE = 1.5;
const LABEL_ANCHORS: ('top' | 'bottom' | 'left' | 'right')[] = ['top', 'bottom', 'left', 'right'];
export const HUT_CATEGORIES = ['alpine_hut', 'wilderness_hut'] as const;

/** Badge colours: open, closed, unknown. */
export const HUT_STATUS_COLORS = { open: '#1F8A3B', closed: '#C62828', unknown: '#8A949C' };

/** Texts of the hover card (#1179), in both languages. */
const HOVER_TEXT = {
  ro: {
    elevation: 'Altitudine',
    hours: 'Program (OpenStreetMap)',
    capacity: 'Capacitate',
    places: 'locuri',
    phone: 'Telefon',
    website: 'Site',
    loading: 'Se încarcă detaliile…',
    failed: 'Detaliile cabanei nu au putut fi încărcate.',
  },
  en: {
    elevation: 'Elevation',
    hours: 'Hours (OpenStreetMap)',
    capacity: 'Capacity',
    places: 'places',
    phone: 'Phone',
    website: 'Website',
    loading: 'Loading details…',
    failed: 'The hut details could not be loaded.',
  },
} as const;

/** Real details of a hut from its place page: hours, capacity, contact; missing ones are left out. */
function HutFacts({ id, locale }: { id: string; locale: string }) {
  const h = locale === 'en' ? HOVER_TEXT.en : HOVER_TEXT.ro;
  const place = useQuery({
    queryKey: placeKey(id),
    queryFn: ({ signal }) => fetchPlace(id, signal),
    staleTime: 5 * 60 * 1000,
  });
  if (place.isError) return <p className="text-xs text-text-muted">{h.failed}</p>;
  if (!place.data) return <p className="text-xs text-text-muted">{h.loading}</p>;
  const { facts, ele_m: ele } = place.data;
  const link = 'underline underline-offset-4';
  // Only what is known: a missing detail is left out of the small card (the place page lists all).
  const rows: [string, ReactNode][] = [];
  if (ele !== null) rows.push([h.elevation, `${Math.round(ele)} m`]);
  if (facts.opening_hours) rows.push([h.hours, facts.opening_hours]);
  if (facts.capacity !== null) rows.push([h.capacity, `${facts.capacity} ${h.places}`]);
  if (facts.phone) {
    rows.push([
      h.phone,
      <a key="phone" href={`tel:${facts.phone.replace(/[^\d+]/g, '')}`} className={link}>
        {facts.phone}
      </a>,
    ]);
  }
  if (facts.website) {
    rows.push([
      h.website,
      <a
        key="website"
        href={facts.website}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className={`${link} break-all`}
      >
        {facts.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
      </a>,
    ]);
  }
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      {rows.map(([label, value]) => (
        <p key={label}>
          <span className="font-medium">{label}: </span>
          {value}
        </p>
      ))}
    </div>
  );
}

/** The hover card is only for pointers that can hover; on touch screens a tap opens the card. */
function canHover(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

const hutsSchema = z.object({
  items: z.array(
    z.object({
      poi_id: z.string(),
      category: z.string(),
      name: z.string().nullable(),
      lon: z.number(),
      lat: z.number(),
      status: z.enum(['open', 'closed', 'unknown']),
      status_from: z.enum(['keeper', 'program']).nullable(),
      updated_at: z.string().nullable(),
      stale: z.boolean(),
      program: hutProgramSchema.nullable().optional(),
    }),
  ),
});
type Hut = z.infer<typeof hutsSchema>['items'][number];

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
const NOT_A_HUT = ['!', ['in', ['get', 'category'], ['literal', [...HUT_CATEGORIES]]]];

/**
 * Huts and refuges with their status (#715, #793): the keeper's recent status, else the schedule found online: a small badge on each icon (open, closed,
 * unknown) and the status with its date on click. Without a recent status a hut is „unknown”, never
 * open. While the statuses load or when they fail, the huts stay as plain points of interest.
 */
export function HutStatusLayer({
  onlyOpen,
  hiddenCategories = [],
}: {
  onlyOpen: boolean;
  /** Categories switched off in the layers panel (#716); huts of those categories are not drawn. */
  hiddenCategories?: readonly string[];
}) {
  const t = useTranslations('map-layers');
  const locale = useLocale();
  const { map, styleVersion } = useMap();
  const [selected, setSelected] = useState<Hut | null>(null);
  const [hovered, setHovered] = useState<{ hut: Hut; x: number; y: number } | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const query = useQuery({
    queryKey: ['hut-status-map'],
    queryFn: ({ signal }) => apiFetch('/api/v1/pois/hut-status', { schema: hutsSchema, signal }),
    staleTime: 5 * 60 * 1000,
  });

  const hiddenKey = hiddenCategories.join(',');

  const data = useMemo<FeatureCollection>(() => {
    if (!query.data) return EMPTY;
    return {
      type: 'FeatureCollection',
      features: query.data.items
        .filter((hut) => !onlyOpen || hut.status === 'open')
        .filter((hut) => !hiddenKey.split(',').includes(hut.category))
        .map((hut) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [hut.lon, hut.lat] },
          properties: {
            id: hut.poi_id,
            category: hut.category,
            name: hut.name ?? '',
            status: hut.status,
          },
        })),
    };
  }, [query.data, onlyOpen, hiddenKey]);

  useMapLayer({
    id: SOURCE_ID,
    source: { type: 'geojson', data: EMPTY as never },
    group: 'pois',
    layers: [
      {
        id: ICON_ID,
        type: 'symbol',
        minzoom: MIN_ZOOM,
        layout: {
          'icon-image': ['concat', 'poi-', ['get', 'category']],
          // A hut is never hidden by a nearby label: its status must stay visible.
          'icon-allow-overlap': true,
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
          'text-variable-anchor': LABEL_ANCHORS,
          'text-radial-offset': LABEL_DISTANCE,
          'text-optional': true,
        },
        paint: { 'text-color': '#1B1F1C', 'text-halo-width': 0 },
      },
      {
        id: BADGE_ID,
        type: 'circle',
        minzoom: MIN_ZOOM,
        paint: {
          'circle-radius': 5,
          'circle-translate': BADGE_OFFSET,
          'circle-translate-anchor': 'viewport',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 1.5,
          'circle-color': [
            'match',
            ['get', 'status'],
            'open', HUT_STATUS_COLORS.open,
            'closed', HUT_STATUS_COLORS.closed,
            HUT_STATUS_COLORS.unknown,
          ] as never, // prettier-ignore
        },
      },
    ],
  });

  // Copy the look of the style's labels (font, colours) so the huts match the other points.
  useEffect(() => {
    if (!map || styleVersion === 0 || !map.getLayer(POI_LAYER) || !map.getLayer(ICON_ID)) return;
    for (const property of ['text-font'] as const) {
      const value = map.getLayoutProperty(POI_LAYER, property);
      if (value !== undefined) map.setLayoutProperty(ICON_ID, property, value);
    }
    for (const property of ['text-color', 'text-halo-color', 'text-halo-width'] as const) {
      const value = map.getPaintProperty(POI_LAYER, property);
      if (value !== undefined) map.setPaintProperty(ICON_ID, property, value as never);
    }
  }, [map, styleVersion]);

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(data as never);
    // Once the statuses are here, the huts are drawn only by this layer. The categories the user
    // switched off are left out of the points layer too (#716).
    if (map.getLayer(POI_LAYER)) {
      const clauses: unknown[] = [NOT_A_PEAK];
      if (query.data) clauses.push(NOT_A_HUT);
      if (hiddenKey) {
        clauses.push(['!', ['in', ['get', 'category'], ['literal', hiddenKey.split(',')]]]);
      }
      map.setFilter(POI_LAYER, (clauses.length === 1 ? clauses[0] : ['all', ...clauses]) as never);
    }
  }, [map, styleVersion, data, query.data, hiddenKey]);

  useEffect(
    () => () => {
      if (map?.getStyle() && map.getLayer(POI_LAYER)) map.setFilter(POI_LAYER, NOT_A_PEAK as never);
    },
    [map],
  );

  useMapClick([ICON_ID, BADGE_ID], (event) => {
    const feature = event.features?.[0] as MapGeoJSONFeature | undefined;
    const id = feature?.properties?.id as string | undefined;
    const hut = query.data?.items.find((item) => item.poi_id === id);
    if (hut) setSelected(hut);
  });

  // On desktop, the pointer over a hut shows a card with its real details (#1179); a short delay
  // keeps it from flashing while the pointer only passes over.
  useMapHover([ICON_ID, BADGE_ID], (event) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    if (!event || !canHover()) {
      // Long enough to move the pointer onto the card, whose links can be clicked.
      hoverTimer.current = setTimeout(() => setHovered(null), 350);
      return;
    }
    const id = event.features?.[0]?.properties?.id as string | undefined;
    const hut = query.data?.items.find((item) => item.poi_id === id);
    if (!hut) return;
    const { x, y } = event.point;
    hoverTimer.current = setTimeout(() => setHovered({ hut, x, y }), 150);
  });

  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );

  if (query.isError) {
    return (
      <p
        role="alert"
        className="fixed bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised md:w-80"
      >
        {t('huts.loadFailed')}
      </p>
    );
  }
  const hoverCard = hovered ? (
    <HutHoverCard
      hut={hovered.hut}
      x={hovered.x}
      y={hovered.y}
      map={map}
      label={t(`poi.${hovered.hut.category}`)}
      statusLabel={t(`huts.status.${hovered.hut.status}`)}
      locale={locale}
      detailsLabel={t('huts.details')}
      onEnter={() => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
      }}
      onLeave={() => setHovered(null)}
    />
  ) : null;
  if (!selected) return hoverCard;

  const date = selected.updated_at
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'Europe/Bucharest' }).format(
        new Date(selected.updated_at),
      )
    : null;
  return (
    <>
    {hoverCard}
    <section
      aria-label={t('huts.selected')}
      className="fixed bottom-4 left-4 z-40 flex max-h-[70dvh] w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto rounded-control bg-surface p-3 text-text shadow-raised md:w-80"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">
            {selected.name ?? t(`poi.${selected.category}`)}
          </h3>
          <p className="text-xs text-text-muted">{t(`poi.${selected.category}`)}</p>
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="min-h-11 px-2 text-sm underline underline-offset-4"
        >
          {t('huts.close')}
        </button>
      </div>
      <p className="flex items-center gap-2 text-sm">
        <span
          aria-hidden="true"
          className="inline-block size-3 rounded-full border border-white"
          style={{ backgroundColor: HUT_STATUS_COLORS[selected.status] }}
        />
        <span className="font-medium">{t(`huts.status.${selected.status}`)}</span>
      </p>
      {selected.status_from === 'program' ? (
        <p className="text-xs text-text-muted">{t('huts.fromProgram')}</p>
      ) : (
        <p className="text-xs text-text-muted">
          {selected.stale && date
            ? t('huts.stale', { date })
            : date
              ? t('huts.updated', { date })
              : t('huts.never')}
        </p>
      )}
      {selected.program ? <HutProgramDetails program={selected.program} compact /> : null}
      <RefugeNotice category={selected.category} />
      <HutFacts id={selected.poi_id} locale={locale} />
      <Link href={`/places/${selected.poi_id}`} className="text-sm underline underline-offset-4">
        {t('huts.details')}
      </Link>
    </section>
    </>
  );
}

/** The card shown near the pointer while it is over a hut (desktop only). */
function HutHoverCard({
  hut,
  x,
  y,
  map,
  label,
  statusLabel,
  locale,
  detailsLabel,
  onEnter,
  onLeave,
}: {
  hut: Hut;
  x: number;
  y: number;
  map: ReturnType<typeof useMap>['map'];
  label: string;
  statusLabel: string;
  locale: string;
  detailsLabel: string;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const rect = map?.getContainer().getBoundingClientRect();
  if (!rect) return null;
  const width = 288;
  const left = Math.min(Math.max(8, rect.left + x + 8), window.innerWidth - width - 8);
  // Close to the pointer (8 px), so it can move onto the card without crossing much map.
  const top = Math.max(8, Math.min(rect.top + y + 8, window.innerHeight - 320));
  return (
    <div
      role="dialog"
      aria-label={hut.name ?? label}
      style={{ left, top, width }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      className="fixed z-50 flex max-h-[60dvh] flex-col gap-2 overflow-y-auto rounded-control bg-surface p-3 text-text shadow-raised"
    >
      <div>
        <h3 className="text-sm font-semibold">{hut.name ?? label}</h3>
        <p className="text-xs text-text-muted">{label}</p>
      </div>
      <p className="flex items-center gap-2 text-sm">
        <span
          aria-hidden="true"
          className="inline-block size-3 rounded-full border border-white"
          style={{ backgroundColor: HUT_STATUS_COLORS[hut.status] }}
        />
        <span className="font-medium">{statusLabel}</span>
      </p>
      {hut.program ? <HutProgramDetails program={hut.program} compact /> : null}
      <RefugeNotice category={hut.category} />
      <HutFacts id={hut.poi_id} locale={locale} />
      <Link href={`/places/${hut.poi_id}`} className="text-sm underline underline-offset-4">
        {detailsLabel}
      </Link>
    </div>
  );
}

'use client';

import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';
import { TerrainToggle } from '@/features/map-terrain/TerrainToggle';

import type { Checkpoint, MeetingPoint } from './schemas';

const SOURCE = 'groups-data';
const GROUP = 'groups';
const LINE_LAYER = 'groups-line';
const MEETING_LAYER = 'groups-meeting';
const CHECKPOINT_LAYER = 'groups-checkpoints';

// Colours that read on the light, dark and sun map styles (white outlines carry the shapes).
const LINE_COLOR = '#0b5cad';
const MEETING_COLOR = '#b45309';
const CHECKPOINT_COLOR = '#1d4ed8';

type Position = [number, number];

interface Feature {
  type: 'Feature';
  properties: { kind: 'line' | 'meeting' | 'checkpoint' };
  geometry:
    { type: 'Point'; coordinates: Position } | { type: 'LineString'; coordinates: number[][] };
}
interface Collection {
  type: 'FeatureCollection';
  features: Feature[];
}

export interface GroupMapData {
  /** Line of the plan or trail, `[lon, lat, ...]` positions. */
  line: number[][] | null;
  meetingPoint: Pick<MeetingPoint, 'lon' | 'lat'> | null;
  checkpoints: readonly Pick<Checkpoint, 'lon' | 'lat'>[];
}

export function mapData({ line, meetingPoint, checkpoints }: GroupMapData): Collection {
  const features: Feature[] = [];
  if (line && line.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { kind: 'line' },
      geometry: { type: 'LineString', coordinates: line },
    });
  }
  if (meetingPoint) {
    features.push({
      type: 'Feature',
      properties: { kind: 'meeting' },
      geometry: { type: 'Point', coordinates: [meetingPoint.lon, meetingPoint.lat] },
    });
  }
  for (const point of checkpoints) {
    features.push({
      type: 'Feature',
      properties: { kind: 'checkpoint' },
      geometry: { type: 'Point', coordinates: [point.lon, point.lat] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** `[west, south, east, north]` of everything drawn, or `null` for an empty map. */
export function boundsOf(data: Collection): [Position, Position] | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const feature of data.features) {
    const positions =
      feature.geometry.type === 'Point'
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates;
    for (const [lon, lat] of positions) {
      if (lon === undefined || lat === undefined) continue;
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  }
  return Number.isFinite(west)
    ? [
        [west, south],
        [east, north],
      ]
    : null;
}

function GroupLayers({
  data,
  onPick,
}: {
  data: GroupMapData;
  onPick?: ((lon: number, lat: number) => void) | undefined;
}) {
  const { map, reducedMotion } = useMap();
  const collection = useMemo(() => mapData(data), [data]);

  useMapLayer({
    id: SOURCE,
    group: GROUP,
    source: { type: 'geojson', data: collection },
    layers: [
      {
        id: `${LINE_LAYER}-casing`,
        type: 'line',
        filter: ['==', ['get', 'kind'], 'line'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 8 },
      },
      {
        id: LINE_LAYER,
        type: 'line',
        filter: ['==', ['get', 'kind'], 'line'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': LINE_COLOR, 'line-width': 4 },
      },
      {
        id: CHECKPOINT_LAYER,
        type: 'circle',
        filter: ['==', ['get', 'kind'], 'checkpoint'],
        paint: {
          'circle-radius': 8,
          'circle-color': CHECKPOINT_COLOR,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      },
      {
        id: MEETING_LAYER,
        type: 'circle',
        filter: ['==', ['get', 'kind'], 'meeting'],
        paint: {
          'circle-radius': 12,
          'circle-color': MEETING_COLOR,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 4,
        },
      },
    ],
  });

  // Keeps the source current after the first load (the layers read their data once).
  useEffect(() => {
    if (!map) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(collection);
  }, [map, collection]);

  // Shows everything on the map whenever the plan, trail or points change.
  const bounds = useMemo(() => boundsOf(collection), [collection]);
  const boundsKey = bounds ? bounds.flat().join(',') : '';
  useEffect(() => {
    if (!map || !bounds) return;
    map.fitBounds(bounds, { padding: 48, maxZoom: 15, animate: !reducedMotion });
    // `bounds` is derived from `boundsKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, boundsKey, reducedMotion]);

  useEffect(() => {
    if (!map || !onPick) return;
    const onClick = (event: MapLayerMouseEvent) => onPick(event.lngLat.lng, event.lngLat.lat);
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map, onPick]);

  return null;
}

/**
 * The map of a group: the plan or trail line, the meeting point (large, orange) and the checkpoints
 * (small, blue). The list next to the map carries the same information in text. With `onPick`, a
 * click or tap on the map reports a position (used to choose the meeting point).
 */
export function GroupMap({
  data,
  onPick,
  className,
  terrain = false,
}: {
  data: GroupMapData;
  onPick?: (lon: number, lat: number) => void;
  className?: string;
  /** Adds the „3D” button (relief and tilt), as on the trail page. */
  terrain?: boolean;
}) {
  const t = useTranslations('groups');
  // Only what is drawn: a tour has no checkpoints, a new group may have no line yet.
  const legend = [
    data.line?.length ? t('map.legendLine') : null,
    data.meetingPoint ? t('map.legendMeeting') : null,
    data.checkpoints.length ? t('map.legendCheckpoints') : null,
  ].filter((part): part is string => part !== null);
  return (
    // The legend sits under the map, outside its fixed height, so nothing below covers it.
    <div className="flex flex-col gap-1">
      <div className={`overflow-hidden rounded-lg ${className ?? 'h-80'}`}>
        <MapView
          glass={terrain}
          controls={terrain ? <TerrainToggle glass /> : undefined}
          className="h-full"
        >
          <GroupLayers data={data} onPick={onPick} />
        </MapView>
      </div>
      {legend.length ? (
        <p className="text-sm text-text-muted">
          {t('map.legendIntro')}: {legend.join(', ')}.
        </p>
      ) : null}
    </div>
  );
}

'use client';

import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { useEffect } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

import type { MountainEvent } from './client';

const SOURCE = 'mountain-events';
const PICK_SOURCE = 'mountain-event-pick';

export type PickedPosition = { lon: number; lat: number };

function Points({ events, selectedId }: { events: MountainEvent[]; selectedId: string | null }) {
  const { map, styleVersion } = useMap();
  useMapLayer({
    id: SOURCE,
    group: 'events',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: [
      {
        id: `${SOURCE}-dot`,
        type: 'circle',
        paint: {
          'circle-radius': ['case', ['get', 'selected'], 10, 7],
          'circle-color': '#1E5BB8',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
        },
      },
    ],
  });
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: events.map((event) => ({
        type: 'Feature',
        properties: { id: event.id, selected: event.id === selectedId },
        geometry: event.geometry,
      })),
    });
  }, [map, styleVersion, events, selectedId]);
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const chosen = events.find((event) => event.id === selectedId);
    if (chosen) map.easeTo({ center: [chosen.geometry.coordinates[0], chosen.geometry.coordinates[1]], animate: false });
  }, [map, styleVersion, events, selectedId]);
  return null;
}

/** The approved events as points, each on its own place; the selected one is larger. */
export function EventsMap({
  events,
  selectedId,
  label,
}: {
  events: MountainEvent[];
  selectedId: string | null;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="h-80 overflow-hidden rounded-card border border-border shadow-card"
    >
      <MapView className="h-full">
        <Points events={events} selectedId={selectedId} />
      </MapView>
    </div>
  );
}

function PickLayer({
  position,
  onPick,
}: {
  position: PickedPosition | null;
  onPick: (position: PickedPosition) => void;
}) {
  const { map, styleVersion } = useMap();
  useMapLayer({
    id: PICK_SOURCE,
    group: 'events',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: [
      {
        id: `${PICK_SOURCE}-dot`,
        type: 'circle',
        paint: {
          'circle-radius': 8,
          'circle-color': '#ffffff',
          'circle-stroke-width': 4,
          'circle-stroke-color': '#1E5BB8',
        },
      },
    ],
  });
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = map.getSource(PICK_SOURCE) as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: position
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [position.lon, position.lat] },
            },
          ]
        : [],
    });
  }, [map, styleVersion, position]);
  useEffect(() => {
    if (!map) return;
    const listener = (event: MapMouseEvent) =>
      onPick({ lon: event.lngLat.lng, lat: event.lngLat.lat });
    map.on('click', listener);
    return () => {
      map.off('click', listener);
    };
  }, [map, onPick]);
  return null;
}

/** A small map where a click chooses the place of a proposed event. */
export function EventPlacePicker({
  position,
  onPick,
  label,
}: {
  position: PickedPosition | null;
  onPick: (position: PickedPosition) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="h-64 overflow-hidden rounded-md border border-border"
    >
      <MapView className="h-full">
        <PickLayer position={position} onPick={onPick} />
      </MapView>
    </div>
  );
}

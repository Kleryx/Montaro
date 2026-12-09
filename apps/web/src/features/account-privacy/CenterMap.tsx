'use client';

import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useRef } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

const SOURCE = 'privacy-zone-center';
/** Roughly the middle of Romania, shown until a center is chosen. */
const ROMANIA_CENTER: [number, number] = [25, 45.9];
const ROMANIA_ZOOM = 5.5;
const EARTH_RADIUS_M = 6371008.8;
const CIRCLE_STEPS = 64;

export type CenterPoint = { lon: number; lat: number };

/** A polygon ring approximating a circle of `radiusM` meters around the point. */
function circleRing(point: CenterPoint, radiusM: number): [number, number][] {
  const lat = (point.lat * Math.PI) / 180;
  const lon = (point.lon * Math.PI) / 180;
  const angular = radiusM / EARTH_RADIUS_M;
  const ring: [number, number][] = [];
  for (let step = 0; step <= CIRCLE_STEPS; step += 1) {
    const bearing = (2 * Math.PI * step) / CIRCLE_STEPS;
    const latOut = Math.asin(
      Math.sin(lat) * Math.cos(angular) + Math.cos(lat) * Math.sin(angular) * Math.cos(bearing),
    );
    const lonOut =
      lon +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(lat),
        Math.cos(angular) - Math.sin(lat) * Math.sin(latOut),
      );
    ring.push([(lonOut * 180) / Math.PI, (latOut * 180) / Math.PI]);
  }
  return ring;
}

function Layers({
  center,
  radius,
  onPick,
}: {
  center: CenterPoint | null;
  radius: number;
  onPick: (point: CenterPoint) => void;
}) {
  const { map, styleVersion } = useMap();

  useMapLayer({
    id: SOURCE,
    group: 'privacy-zone',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: [
      {
        id: `${SOURCE}-area`,
        type: 'fill',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#1E5BB8', 'fill-opacity': 0.2 },
      },
      {
        id: `${SOURCE}-outline`,
        type: 'line',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'line-color': '#1E5BB8', 'line-width': 2, 'line-dasharray': [2, 1] },
      },
      {
        id: `${SOURCE}-dot`,
        type: 'circle',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 8,
          'circle-color': '#ffffff',
          'circle-stroke-width': 4,
          'circle-stroke-color': '#1E5BB8',
        },
      },
    ],
  });

  // Marker and radius circle follow the coordinates and the chosen radius.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: center
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Polygon', coordinates: [circleRing(center, radius)] },
            },
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [center.lon, center.lat] },
            },
          ]
        : [],
    });
  }, [map, styleVersion, center, radius]);

  // Keep a typed center in view without moving the map when it is already visible.
  const lon = center?.lon;
  const lat = center?.lat;
  useEffect(() => {
    if (!map || styleVersion === 0 || lon === undefined || lat === undefined) return;
    if (!map.getBounds().contains([lon, lat])) {
      map.jumpTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 13) });
    }
  }, [map, styleVersion, lon, lat]);

  useEffect(() => {
    if (!map) return;
    const listener = (event: MapMouseEvent) =>
      onPick({ lon: event.lngLat.lng, lat: event.lngLat.lat });
    map.on('click', listener);
    return () => {
      map.off('click', listener);
    };
  }, [map, onPick]);

  // Show the whole country on the first style load when there is no center yet.
  const framed = useRef(false);
  useEffect(() => {
    if (!map || styleVersion === 0 || framed.current) return;
    framed.current = true;
    if (lon === undefined) map.jumpTo({ center: ROMANIA_CENTER, zoom: ROMANIA_ZOOM });
  }, [map, styleVersion, lon]);

  return null;
}

/** The map of the zone form: a click chooses the center; the circle shows the radius. */
export function CenterMap({
  center,
  radius,
  onPick,
}: {
  center: CenterPoint | null;
  radius: number;
  onPick: (point: CenterPoint) => void;
}) {
  return (
    <div className="h-64 overflow-hidden rounded-md border border-border">
      <MapView className="h-full">
        <Layers center={center} radius={radius} onPick={onPick} />
      </MapView>
    </div>
  );
}

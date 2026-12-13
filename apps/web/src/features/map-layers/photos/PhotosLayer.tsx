'use client';

import type { LegendEntry } from '@montaro/map-style';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { GeoJSONSource } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import { useMap, useMapClick, useMapHover, useMapLayer } from '@/features/map';
import { fetchMapPhotos, photoPosition } from '@/features/trail-photos/api';
import { PhotoLightbox } from '@/features/trail-photos/PhotoLightbox';

/** Group of the layer: its switch is in the layers panel, off until the user turns it on. */
export const PHOTOS_GROUP = 'photos';
const SOURCE_ID = 'map-photos';
const CIRCLE_ID = 'map-photos-circle';
const CLUSTER_ID = 'map-photos-cluster';
const PHOTO_ICON = 'montaro-photo';
const STACK_ICON = 'montaro-photo-stack';
const FONT = ['Noto Sans Bold'];
/** Below this zoom the area is too large to list photos; the layer asks to zoom in. */
const MIN_ZOOM = 10;
/** Boxes are snapped to this grid (degrees), so a small pan does not ask again. */
const GRID = 0.05;
const BUBBLE_COLOR = '#0B5C7A';

export const PHOTOS_LEGEND: LegendEntry[] = [
  { color: BUBBLE_COLOR, labelKey: 'map-layers.photosMap.legend' },
];

type Box = [west: number, south: number, east: number, north: number];

interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { id: string };
  }[];
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

function snap(box: Box): Box {
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  return [
    clamp(Math.floor(box[0] / GRID) * GRID, -180, 180),
    clamp(Math.floor(box[1] / GRID) * GRID, -90, 90),
    clamp(Math.ceil(box[2] / GRID) * GRID, -180, 180),
    clamp(Math.ceil(box[3] / GRID) * GRID, -90, 90),
  ].map((value) => Math.round(value * 100) / 100) as Box;
}

/** A white rounded tile with a teal picture glyph (frame, sun, two peaks), drawn once per style. */
function drawPhotoIcon(stack: boolean): { width: number; height: number; data: Uint8ClampedArray } {
  const ratio = 2;
  const size = 34 * ratio;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(ratio, ratio);
  const tile = (x: number, y: number, fill: string) => {
    ctx.save();
    ctx.shadowColor = 'rgba(16, 32, 24, 0.35)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, 24, 24, 7);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.roundRect(x + 2.5, y + 2.5, 19, 19, 5);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  if (stack) tile(8, 3, '#3F8FA8');
  const x = stack ? 3 : 5;
  const y = stack ? 8 : 5;
  tile(x, y, BUBBLE_COLOR);
  // The glyph: sun and two peaks, white.
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(x + 16, y + 8.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 5, y + 19);
  ctx.lineTo(x + 10.5, y + 10.5);
  ctx.lineTo(x + 14, y + 15);
  ctx.lineTo(x + 16, y + 12.5);
  ctx.lineTo(x + 19.5, y + 19);
  ctx.closePath();
  ctx.fill();
  const image = ctx.getImageData(0, 0, size, size);
  return { width: size, height: size, data: image.data };
}

/**
 * Photos on the map (#749): small bubbles at the position of each visible photo in the area on
 * screen; a click opens the photo. Only photos with a position appear: a user's photo has one only
 * when they chose to share it, and the API never sends pending or rejected photos here.
 */
export function PhotosLayer({ enabled }: { enabled: boolean }) {
  const t = useTranslations('map-layers');
  const { map, styleVersion } = useMap();
  const [box, setBox] = useState<Box | null>(null);
  const [zoomedOut, setZoomedOut] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!map || !enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      if (map.getZoom() < MIN_ZOOM) {
        setZoomedOut(true);
        setBox(null);
        return;
      }
      setZoomedOut(false);
      const [[west, south], [east, north]] = map.getBounds().toArray() as [
        [number, number],
        [number, number],
      ];
      const next = snap([west, south, east, north]);
      setBox((current) => (current && current.every((v, i) => v === next[i]) ? current : next));
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(read, 250);
    };
    read();
    map.on('moveend', schedule);
    return () => {
      clearTimeout(timer);
      map.off('moveend', schedule);
    };
  }, [map, enabled]);

  const query = useQuery({
    queryKey: ['map-photos', box],
    queryFn: ({ signal }) => fetchMapPhotos(box as Box, signal),
    enabled: enabled && box !== null,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });

  const photos = useMemo(
    () => (enabled && query.data ? query.data.items.filter((p) => photoPosition(p) && p.urls) : []),
    [enabled, query.data],
  );
  const data = useMemo<FeatureCollection>(() => {
    if (photos.length === 0) return EMPTY;
    return {
      type: 'FeatureCollection',
      features: photos.flatMap((photo) => {
        const position = photoPosition(photo);
        return position
          ? [
              {
                type: 'Feature' as const,
                geometry: {
                  type: 'Point' as const,
                  coordinates: [position.lon, position.lat] as [number, number],
                },
                properties: { id: photo.id },
              },
            ]
          : [];
      }),
    };
  }, [photos]);

  // The icons are drawn in the page: they must exist before the layers ask for them.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    if (!map.hasImage(PHOTO_ICON)) map.addImage(PHOTO_ICON, drawPhotoIcon(false), { pixelRatio: 2 });
    if (!map.hasImage(STACK_ICON)) map.addImage(STACK_ICON, drawPhotoIcon(true), { pixelRatio: 2 });
  }, [map, styleVersion]);

  useMapLayer({
    id: SOURCE_ID,
    source: {
      type: 'geojson',
      data: EMPTY as never,
      cluster: true,
      clusterRadius: 36,
      clusterMaxZoom: 16,
    },
    group: PHOTOS_GROUP,
    layers: [
      {
        id: CLUSTER_ID,
        type: 'symbol',
        filter: ['has', 'point_count'],
        layout: {
          'icon-image': STACK_ICON,
          'icon-size': 1,
          'icon-allow-overlap': true,
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': FONT,
          'text-size': 11,
          'text-offset': [1.25, -1.2],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#FFFFFF',
          'text-halo-color': BUBBLE_COLOR,
          'text-halo-width': 2.2,
        },
      },
      {
        id: CIRCLE_ID,
        type: 'symbol',
        filter: ['!', ['has', 'point_count']],
        layout: { 'icon-image': PHOTO_ICON, 'icon-size': 1, 'icon-allow-overlap': true },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(data as never);
  }, [map, styleVersion, data]);

  useMapClick([CIRCLE_ID], (event) => {
    const id = event.features?.[0]?.properties?.id;
    if (typeof id === 'string') setSelected(id);
  });
  // A stack of photos opens zoomed in until the photos come apart.
  useMapClick([CLUSTER_ID], (event) => {
    const feature = event.features?.[0];
    const clusterId = feature?.properties?.cluster_id;
    const source = map?.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (!map || !source || typeof clusterId !== 'number' || feature?.geometry.type !== 'Point') return;
    const center = feature.geometry.coordinates as [number, number];
    void source.getClusterExpansionZoom(clusterId).then((zoom) => map.easeTo({ center, zoom }));
  });
  useMapHover([CIRCLE_ID, CLUSTER_ID], () => {});

  const note =
    'fixed bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised md:w-80';
  return (
    <>
      {enabled && query.isError ? (
        <p role="alert" className={note}>
          {t('photosMap.loadFailed')}
        </p>
      ) : enabled && zoomedOut ? (
        <p role="status" className={note}>
          {t('photosMap.zoomIn')}
        </p>
      ) : enabled && query.data?.truncated ? (
        <p role="status" className={note}>
          {t('photosMap.truncated')}
        </p>
      ) : null}
      <PhotoLightbox
        photos={photos}
        initialPhotoId={selected}
        onIndexChange={(index) => {
          if (index === null) setSelected(null);
        }}
      />
    </>
  );
}

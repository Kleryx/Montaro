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

  useMapLayer({
    id: SOURCE_ID,
    source: { type: 'geojson', data: EMPTY as never },
    group: PHOTOS_GROUP,
    layers: [
      {
        id: CIRCLE_ID,
        type: 'circle',
        paint: {
          'circle-radius': 7,
          'circle-color': BUBBLE_COLOR,
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2.5,
        },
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
  useMapHover([CIRCLE_ID], () => {});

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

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
/** Width taken by the photo panel on a wide screen (panel width plus its margins). */
const PANEL_SIDE_PX = 496;
const BUBBLE_COLOR = '#0B5C7A';
/** From this zoom the photos show as pins with their thumbnail; below it, the small icon. */
const PIN_ZOOM = 13;
/** At most this many thumbnails are loaded at once (the ones closest to the map center). */
const MAX_PINS = 120;
const PIN_ICON_PREFIX = 'montaro-photo-pin-';

export const PHOTOS_LEGEND: LegendEntry[] = [
  { color: BUBBLE_COLOR, labelKey: 'map-layers.photosMap.legend' },
];

type Box = [west: number, south: number, east: number, north: number];

interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { id: string; icon: string };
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
 * A pin: a square with the thumbnail (cover-fitted) in a white frame and a white triangle below it
 * that marks the place. The tip of the triangle is the bottom center of the image.
 */
function drawPinIcon(image: CanvasImageSource, width: number, height: number) {
  const ratio = 2;
  const box = 48;
  const frame = 3;
  const tip = 9;
  const w = box + 4;
  const h = box + tip + 4;
  const canvas = document.createElement('canvas');
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(ratio, ratio);
  const x = 2;
  const y = 2;
  ctx.save();
  ctx.shadowColor = 'rgba(16, 32, 24, 0.45)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(x, y, box, box, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + box - 1);
  ctx.lineTo(w / 2 + 8, y + box - 1);
  ctx.lineTo(w / 2, y + box + tip);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const inner = box - frame * 2;
  const scale = Math.max(inner / width, inner / height);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + frame, y + frame, inner, inner, 4);
  ctx.clip();
  ctx.drawImage(
    image,
    x + frame + (inner - width * scale) / 2,
    y + frame + (inner - height * scale) / 2,
    width * scale,
    height * scale,
  );
  ctx.restore();
  return { width: w * ratio, height: h * ratio, data: ctx.getImageData(0, 0, w * ratio, h * ratio).data };
}

function loadThumb(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('thumbnail failed'));
    img.src = url;
  });
}

/**
 * Photos on the map (#749, #933): at the position of each visible photo in the area on screen, a small
 * icon when zoomed out and a pin with its thumbnail (never the large file) from zoom 13; a click
 * opens the photo. Only photos with a position appear: a user's photo has one only
 * when they chose to share it, and the API never sends pending or rejected photos here.
 */
export function PhotosLayer({
  enabled,
  onPhotoOpen,
}: {
  enabled: boolean;
  /** Called when a photo is opened from the map, e.g. so the layers panel can close and not cover it. */
  onPhotoOpen?: () => void;
}) {
  const t = useTranslations('map-layers');
  const { map, styleVersion, reducedMotion } = useMap();
  const [box, setBox] = useState<Box | null>(null);
  const [zoomedOut, setZoomedOut] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [pinsZoom, setPinsZoom] = useState(false);
  const [pins, setPins] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!map || !enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      setPinsZoom(map.getZoom() >= PIN_ZOOM);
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
  const selectedIndex = selected === null ? -1 : photos.findIndex((p) => p.id === selected);
  const selectedPhoto = selectedIndex === -1 ? undefined : photos[selectedIndex];
  const selectedPosition = selectedPhoto ? photoPosition(selectedPhoto) : null;
  const selectedLon = selectedPosition?.lon;
  const selectedLat = selectedPosition?.lat;
  const open = selectedIndex !== -1;

  // The panel covers part of the map: the camera keeps the open photo in the middle of what is left.
  useEffect(() => {
    if (!map || !open || selectedLon === undefined || selectedLat === undefined) return;
    const wide = window.matchMedia('(min-width: 768px)').matches;
    const padding = wide
      ? { top: 0, bottom: 0, left: 0, right: Math.min(window.innerWidth * 0.5, PANEL_SIDE_PX) }
      : { top: 0, left: 0, right: 0, bottom: Math.round(window.innerHeight * 0.5) };
    map.easeTo({
      center: [selectedLon, selectedLat],
      padding,
      duration: reducedMotion ? 0 : 500,
      animate: !reducedMotion,
    });
  }, [map, open, selectedLon, selectedLat, reducedMotion]);

  // When the panel closes the map gets its full area back, without the view jumping.
  useEffect(() => {
    if (!map || !open) return;
    return () => {
      const padding = map.getPadding();
      if (!padding.top && !padding.bottom && !padding.left && !padding.right) return;
      const canvas = map.getCanvas();
      const center = map.unproject([canvas.clientWidth / 2, canvas.clientHeight / 2]);
      map.jumpTo({ center, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    };
  }, [map, open]);

  // The panel closes with Escape (also when focus is on the map or the page) and with a click on the
  // map that is not on a photo or a stack (#972).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="combobox"]')) return;
      setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (!map || !open) return;
    const onMapClick = (event: { point: { x: number; y: number } }) => {
      const hit = map.queryRenderedFeatures([event.point.x, event.point.y] as [number, number], {
        layers: [CIRCLE_ID, CLUSTER_ID].filter((id) => map.getLayer(id)),
      });
      if (hit.length === 0) setSelected(null);
    };
    map.on('click', onMapClick);
    return () => {
      map.off('click', onMapClick);
    };
  }, [map, open]);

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
                properties: {
                  id: photo.id,
                  icon: pins.has(photo.id) ? `${PIN_ICON_PREFIX}${photo.id}` : PHOTO_ICON,
                },
              },
            ]
          : [];
      }),
    };
  }, [photos, pins]);

  // The icons are drawn in the page: they must exist before the layers ask for them.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    if (!map.hasImage(PHOTO_ICON)) map.addImage(PHOTO_ICON, drawPhotoIcon(false), { pixelRatio: 2 });
    if (!map.hasImage(STACK_ICON)) map.addImage(STACK_ICON, drawPhotoIcon(true), { pixelRatio: 2 });
  }, [map, styleVersion]);

  // Thumbnails become pin images. A thumbnail that fails to load keeps the small icon: no fake pin.
  useEffect(() => {
    if (!map || styleVersion === 0 || !enabled || !pinsZoom) return;
    let cancelled = false;
    const center = map.getCenter();
    const wanted = photos
      .flatMap((photo) => {
        const position = photoPosition(photo);
        return position && photo.urls
          ? [
              {
                id: photo.id,
                url: photo.urls.thumb_400,
                distance: Math.hypot(position.lon - center.lng, position.lat - center.lat),
              },
            ]
          : [];
      })
      .sort((a, b) => a.distance - b.distance)
      .slice(0, MAX_PINS);
    for (const item of wanted) {
      const name = `${PIN_ICON_PREFIX}${item.id}`;
      if (map.hasImage(name)) {
        setPins((current) => (current.has(item.id) ? current : new Set(current).add(item.id)));
        continue;
      }
      loadThumb(item.url)
        .then((img) => {
          if (cancelled || map.hasImage(name)) return;
          map.addImage(name, drawPinIcon(img, img.naturalWidth, img.naturalHeight), {
            pixelRatio: 2,
          });
          setPins((current) => new Set(current).add(item.id));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [map, styleVersion, enabled, pinsZoom, photos]);

  useMapLayer({
    id: SOURCE_ID,
    source: {
      type: 'geojson',
      data: EMPTY as never,
      cluster: true,
      clusterRadius: 56,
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
        layout: {
          'icon-image': ['step', ['zoom'], PHOTO_ICON, PIN_ZOOM, ['get', 'icon']],
          'icon-anchor': [
            'step',
            ['zoom'],
            'center',
            PIN_ZOOM,
            ['case', ['==', ['get', 'icon'], PHOTO_ICON], 'center', 'bottom'],
          ],
          'icon-size': 1,
          'icon-allow-overlap': true,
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
    if (typeof id === 'string') {
      setSelected(id);
      onPhotoOpen?.();
    }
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
        presentation="panel"
        index={open ? selectedIndex : null}
        onIndexChange={(index) => setSelected(index === null ? null : (photos[index]?.id ?? null))}
      />
    </>
  );
}

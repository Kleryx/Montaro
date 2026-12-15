'use client';

import type { LegendEntry } from '@montaro/map-style';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  LayerSpecification,
  MapGeoJSONFeature,
} from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useMap, useMapLayer } from '@/features/map';
import { fetchMapPhotos, photoPosition } from '@/features/trail-photos/api';
import { PhotoLightbox, type PhotoPopoverAnchor } from '@/features/trail-photos/PhotoLightbox';

/** Group of the layer: its switch is in the layers panel, off until the user turns it on. */
export const PHOTOS_GROUP = 'photos';
const SOURCE_ID = 'map-photos';
const CIRCLE_ID = 'map-photos-circle';
const CLUSTER_ID = 'map-photos-cluster';
/** The photo layers on the map: a click on them belongs to the photos, not to a trail below. */
export const PHOTO_LAYER_IDS = [CIRCLE_ID, CLUSTER_ID] as const;
/** How far (px) around a click a photo or a stack still counts as hit: the icons are small. */
const HIT_RADIUS = 12;

/** The photo or stack closest to `point` within `HIT_RADIUS`, or `undefined`. */
export function photoFeatureNear(
  map: MapLibreMap,
  point: { x: number; y: number },
): MapGeoJSONFeature | undefined {
  const layers = PHOTO_LAYER_IDS.filter((id) => map.getLayer(id));
  if (layers.length === 0) return undefined;
  const hits = map.queryRenderedFeatures(
    [
      [point.x - HIT_RADIUS, point.y - HIT_RADIUS],
      [point.x + HIT_RADIUS, point.y + HIT_RADIUS],
    ],
    { layers: [...layers] },
  );
  let best: MapGeoJSONFeature | undefined;
  let bestDistance = Infinity;
  for (const hit of hits) {
    if (hit.geometry.type !== 'Point') continue;
    const at = map.project(hit.geometry.coordinates as [number, number]);
    const distance = Math.hypot(at.x - point.x, at.y - point.y);
    if (distance < bestDistance) {
      best = hit;
      bestDistance = distance;
    }
  }
  return best ?? hits[0];
}
const PHOTO_ICON = 'montaro-photo';
const STACK_ICON = 'montaro-photo-stack';
const FONT = ['Noto Sans Bold'];
/** Below this zoom the area is too large to list photos; the layer asks to zoom in. */
const MIN_ZOOM = 10;
/** Boxes are snapped to this grid (degrees), so a small pan does not ask again. */
const GRID = 0.05;
const BUBBLE_COLOR = '#0B5C7A';
/** From this zoom the photos show as pins with their thumbnail; below it, the small icon. */
const PIN_ZOOM = 12;
/** At most this many thumbnails are loaded at once (the ones closest to the map center). */
const MAX_PINS = 40;
/** One thumbnail per square of this size (px) on screen; the other photos keep the small icon. */
const FEATURE_CELL = 200;
/** How much a photo or a stack grows under the pointer. */
const HOVER_SIZE = 1.18;

/** The layout of a symbol layer, as useMapLayer accepts it. */
type SymbolLayout = NonNullable<Extract<LayerSpecification, { type: 'symbol' }>['layout']>;

/** The stack layer's look: the thumbnail pin only for the featured stacks, the icon for the rest. */
function stackLayout(
  featured: ReadonlySet<string>,
): SymbolLayout {
  const isFeatured = ['in', ['get', 'cover'], ['literal', [...featured]]];
  return {
    'icon-image': [
      'step',
      ['zoom'],
      STACK_ICON,
      PIN_ZOOM,
      [
        'case',
        isFeatured,
        ['concat', STACK_PIN_PREFIX, ['get', 'cover'], '|', ['get', 'point_count_abbreviated']],
        STACK_ICON,
      ],
    ],
    'icon-anchor': ['step', ['zoom'], 'center', PIN_ZOOM, ['case', isFeatured, 'bottom', 'center']],
    // On a thumbnail pin the count is drawn on the pin itself.
    'text-field': [
      'step',
      ['zoom'],
      ['get', 'point_count_abbreviated'],
      PIN_ZOOM,
      ['case', isFeatured, '', ['get', 'point_count_abbreviated']],
    ],
    // The expressions are built at runtime; MapLibre's tuple types cannot follow them.
  } as unknown as SymbolLayout;
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}
const PIN_ICON_PREFIX = 'montaro-photo-pin-';

export const PHOTOS_LEGEND: LegendEntry[] = [
  { icon: 'photo-pin', labelKey: 'map-layers.photosMap.legend' },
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

/**
 * The picture glyph (frame with the sun and two peaks cut out of it), plain teal with no white
 * outline (#1064), drawn once per style. A stack has a second, lighter frame behind the first.
 */
function drawPhotoIcon(stack: boolean): { width: number; height: number; data: Uint8ClampedArray } {
  const ratio = 2;
  const size = 34 * ratio;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(ratio, ratio);
  const frame = (x: number, y: number, grow: number) => {
    ctx.beginPath();
    ctx.roundRect(x - grow, y - grow, 24 + 2 * grow, 24 + 2 * grow, 6 + grow);
  };
  if (stack) {
    ctx.fillStyle = '#3F8FA8';
    frame(8, 3, 0);
    ctx.fill();
  }
  const x = stack ? 3 : 5;
  const y = stack ? 8 : 5;
  if (stack) {
    // A transparent gap, not a white one, separates the two frames.
    ctx.globalCompositeOperation = 'destination-out';
    frame(x, y, 1.5);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = BUBBLE_COLOR;
  frame(x, y, 0);
  ctx.fill();
  // Contur negru subțire (#1168).
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  // The sun and the two peaks are cut out of the frame.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(x + 16, y + 8.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 20);
  ctx.lineTo(x + 10.5, y + 10.5);
  ctx.lineTo(x + 14, y + 15);
  ctx.lineTo(x + 16, y + 12.5);
  ctx.lineTo(x + 20.5, y + 20);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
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
  const frame = 2;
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
  ctx.fillStyle = BUBBLE_COLOR;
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
  // Conturul negru subțire al pinului, sub miniatură (#1168).
  ctx.save();
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 1.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.roundRect(x, y, box, box, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + box);
  ctx.lineTo(w / 2, y + box + tip);
  ctx.lineTo(w / 2 + 8, y + box);
  ctx.stroke();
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

/** Prefix of a stack's pin image: `<prefix><cover photo id>|<count>`, drawn when the map asks. */
const STACK_PIN_PREFIX = 'montaro-photo-stackpin-';

/**
 * A stack of photos at close zoom: the pin of one photo of the stack (its thumbnail, or a plain
 * frame while it loads) with a second card behind it and the number of photos in a badge.
 * The size never changes, so the frame can be replaced by the thumbnail in place.
 */
function drawStackPin(image: HTMLImageElement | null, count: string) {
  const ratio = 2;
  const box = 48;
  const frame = 2;
  const tip = 9;
  const w = box + 14;
  const h = box + tip + 12;
  const canvas = document.createElement('canvas');
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(ratio, ratio);
  const x = 2;
  const y = 10;
  ctx.save();
  ctx.shadowColor = 'rgba(16, 32, 24, 0.45)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  // The card behind is a plain lighter frame: no second thumbnail is loaded for it.
  ctx.fillStyle = '#3F8FA8';
  ctx.beginPath();
  ctx.roundRect(x + 5, y - 5, box, box, 6);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(16, 32, 24, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = BUBBLE_COLOR;
  ctx.beginPath();
  ctx.roundRect(x, y, box, box, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + box / 2 - 8, y + box - 1);
  ctx.lineTo(x + box / 2 + 8, y + box - 1);
  ctx.lineTo(x + box / 2, y + box + tip);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Conturul negru subțire al pinului, sub miniatură (#1168).
  ctx.save();
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 1.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.roundRect(x, y, box, box, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + box);
  ctx.lineTo(w / 2, y + box + tip);
  ctx.lineTo(w / 2 + 8, y + box);
  ctx.stroke();
  ctx.restore();
  const inner = box - frame * 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + frame, y + frame, inner, inner, 4);
  ctx.clip();
  if (image) {
    const scale = Math.max(inner / image.naturalWidth, inner / image.naturalHeight);
    ctx.drawImage(
      image,
      x + frame + (inner - image.naturalWidth * scale) / 2,
      y + frame + (inner - image.naturalHeight * scale) / 2,
      image.naturalWidth * scale,
      image.naturalHeight * scale,
    );
  } else {
    ctx.fillStyle = '#DDE3DF';
    ctx.fillRect(x + frame, y + frame, inner, inner);
  }
  ctx.restore();
  // The count, in the top right corner.
  ctx.font = 'bold 11px "Noto Sans", system-ui, sans-serif';
  const label = count;
  const badgeW = Math.max(18, ctx.measureText(label).width + 10);
  const bx = w - badgeW - 1;
  const by = 1;
  ctx.fillStyle = BUBBLE_COLOR;
  ctx.beginPath();
  ctx.roundRect(bx, by, badgeW, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + badgeW / 2, by + 9.5);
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
 * icon when zoomed out and a pin with its thumbnail (never the large file) from zoom 12; a click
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
  const [selected, setSelected] = useState<string | null>(null);
  const [pinsZoom, setPinsZoom] = useState(false);
  const [pins, setPins] = useState<ReadonlySet<string>>(new Set());
  // The photos (or stack covers) shown as thumbnails: one per screen square, the rest as icons, so
  // the map stays light. Those already shown are kept while they stay in view.
  const [featured, setFeatured] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!map || !enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      setPinsZoom(map.getZoom() >= PIN_ZOOM);
      if (map.getZoom() < MIN_ZOOM) {
        setBox(null);
        return;
      }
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

  // The window opens next to the photo's pin: the map moves only when the pin is not in view (after the
  // arrows go to a photo elsewhere), and the window follows the pin while the map moves.
  const [anchor, setAnchor] = useState<PhotoPopoverAnchor | null>(null);
  useEffect(() => {
    if (!map || !open || selectedLon === undefined || selectedLat === undefined) {
      setAnchor(null);
      return;
    }
    const canvas = map.getCanvas();
    const margin = 60;
    const point = map.project([selectedLon, selectedLat]);
    if (
      point.x < margin ||
      point.y < margin ||
      point.x > canvas.clientWidth - margin ||
      point.y > canvas.clientHeight - margin
    ) {
      map.easeTo({ center: [selectedLon, selectedLat], duration: reducedMotion ? 0 : 500, animate: !reducedMotion });
    }
    const update = () => {
      const rect = canvas.getBoundingClientRect();
      const at = map.project([selectedLon, selectedLat]);
      // A pin with a photo stands above its point; a plain icon is centred on it.
      const pin = map.getZoom() >= PIN_ZOOM;
      setAnchor({
        x: rect.left + at.x,
        y: rect.top + at.y,
        above: pin ? 70 : 16,
        below: 16,
        // The bar at the top of the page covers the top of the map.
        area: { top: Math.max(rect.top, 64), right: rect.right, bottom: rect.bottom, left: rect.left },
      });
    };
    update();
    map.on('move', update);
    window.addEventListener('resize', update);
    return () => {
      map.off('move', update);
      window.removeEventListener('resize', update);
    };
  }, [map, open, selectedLon, selectedLat, reducedMotion]);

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
      if (!photoFeatureNear(map, event.point)) setSelected(null);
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
                  icon:
                    featured.has(photo.id) && pins.has(photo.id) ? `${PIN_ICON_PREFIX}${photo.id}` : PHOTO_ICON,
                },
              },
            ]
          : [];
      }),
    };
  }, [photos, pins, featured]);

  // Picks the featured photos once the map has drawn: per screen square the one already featured,
  // otherwise the largest stack.
  useEffect(() => {
    if (!map || !enabled) return;
    const pick = () => {
      if (map.getZoom() < PIN_ZOOM) {
        setFeatured((previous) => (previous.size === 0 ? previous : new Set()));
        return;
      }
      const layers = PHOTO_LAYER_IDS.filter((id) => map.getLayer(id));
      if (layers.length === 0) return;
      const features = map.queryRenderedFeatures({ layers: [...layers] });
      setFeatured((previous) => {
        const cells = new Map<string, { key: string; kept: boolean; weight: number }>();
        for (const feature of features) {
          if (feature.geometry.type !== 'Point') continue;
          const props = feature.properties ?? {};
          const key = typeof props.cluster_id === 'number' ? props.cover : props.id;
          if (typeof key !== 'string') continue;
          const at = map.project(feature.geometry.coordinates as [number, number]);
          const cell = `${Math.floor(at.x / FEATURE_CELL)}:${Math.floor(at.y / FEATURE_CELL)}`;
          const candidate = {
            key,
            kept: previous.has(key),
            weight: typeof props.point_count === 'number' ? props.point_count : 1,
          };
          const current = cells.get(cell);
          if (
            !current ||
            (candidate.kept && !current.kept) ||
            (candidate.kept === current.kept && candidate.weight > current.weight)
          ) {
            cells.set(cell, candidate);
          }
        }
        const next = new Set([...cells.values()].map((item) => item.key));
        return sameSet(previous, next) ? previous : next;
      });
    };
    pick();
    map.on('idle', pick);
    return () => {
      map.off('idle', pick);
    };
  }, [map, enabled]);

  useEffect(() => {
    if (!map || styleVersion === 0 || !map.getLayer(CLUSTER_ID)) return;
    for (const [name, value] of Object.entries(stackLayout(featured))) {
      map.setLayoutProperty(CLUSTER_ID, name, value as never);
    }
  }, [map, styleVersion, featured]);

  // A stack's pin is drawn when the map first asks for it: a frame at once, then the thumbnail of
  // its cover photo in place. A thumbnail that fails to load leaves the frame with the count.
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => {
    if (!map) return;
    const onMissing = (event: { id: string }) => {
      if (!event.id.startsWith(STACK_PIN_PREFIX) || map.hasImage(event.id)) return;
      const [cover, count = ''] = event.id.slice(STACK_PIN_PREFIX.length).split('|');
      map.addImage(event.id, drawStackPin(null, count), { pixelRatio: 2 });
      const url = photosRef.current.find((photo) => photo.id === cover)?.urls?.thumb_400;
      if (!url) return;
      loadThumb(url)
        .then((img) => {
          if (map.hasImage(event.id)) map.updateImage(event.id, drawStackPin(img, count));
        })
        .catch(() => {});
    };
    map.on('styleimagemissing', onMissing);
    return () => {
      map.off('styleimagemissing', onMissing);
    };
  }, [map]);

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
    const wanted = photos
      .filter((photo) => featured.has(photo.id))
      .flatMap((photo) => {
        const position = photoPosition(photo);
        return position && photo.urls
          ? [
              {
                id: photo.id,
                url: photo.urls.thumb_400,
              },
            ]
          : [];
      })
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
  }, [map, styleVersion, enabled, pinsZoom, photos, featured]);

  useMapLayer({
    id: SOURCE_ID,
    source: {
      type: 'geojson',
      data: EMPTY as never,
      cluster: true,
      clusterRadius: 56,
      clusterMaxZoom: 16,
      // The first photo of a stack is its cover: its thumbnail is drawn on the stack's pin.
      clusterProperties: { cover: [['accumulated'], ['get', 'id']] },
    },
    group: PHOTOS_GROUP,
    layers: [
      {
        id: CLUSTER_ID,
        type: 'symbol',
        filter: ['has', 'point_count'],
        layout: {
          ...stackLayout(new Set()),
          'icon-size': 1,
          'icon-allow-overlap': true,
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

  // One click handler for photos and stacks, with a margin around the small icons, so they are
  // easy to hit; the closest one wins.
  const onPhotoOpenRef = useRef(onPhotoOpen);
  onPhotoOpenRef.current = onPhotoOpen;
  useEffect(() => {
    if (!map) return;
    const onClick = (event: { point: { x: number; y: number } }) => {
      const feature = photoFeatureNear(map, event.point);
      if (!feature) return;
      const props = feature.properties ?? {};
      // A stack opens its front photo; the viewer goes on to the others with its arrows.
      const photoId = typeof props.cluster_id === 'number' ? props.cover : props.id;
      if (typeof photoId === 'string') {
        setSelected(photoId);
        onPhotoOpenRef.current?.();
      }
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map]);
  // Under the pointer a photo or a stack grows a little, so it is clear it can be clicked.
  const [hovered, setHovered] = useState<{ stack: boolean; id: string | number } | null>(null);
  useEffect(() => {
    if (!map) return;
    const canvas = map.getCanvas();
    let over = false;
    const onMove = (event: { point: { x: number; y: number } }) => {
      const feature = photoFeatureNear(map, event.point);
      const props = feature?.properties ?? {};
      const next =
        typeof props.cluster_id === 'number'
          ? { stack: true, id: props.cluster_id as number }
          : typeof props.id === 'string'
            ? { stack: false, id: props.id as string }
            : null;
      if (next) canvas.style.cursor = 'pointer';
      else if (over) canvas.style.cursor = '';
      over = next !== null;
      setHovered((current) =>
        current?.stack === next?.stack && current?.id === next?.id ? current : next,
      );
    };
    const onLeave = () => setHovered(null);
    map.on('mousemove', onMove);
    map.on('mouseout', onLeave);
    return () => {
      map.off('mousemove', onMove);
      map.off('mouseout', onLeave);
    };
  }, [map]);
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const grow = (match: unknown) => ['case', match, HOVER_SIZE, 1];
    if (map.getLayer(CIRCLE_ID)) {
      const id = hovered && !hovered.stack ? hovered.id : '';
      map.setLayoutProperty(CIRCLE_ID, 'icon-size', grow(['==', ['get', 'id'], id]) as never);
    }
    if (map.getLayer(CLUSTER_ID)) {
      const id = hovered?.stack ? hovered.id : -1;
      map.setLayoutProperty(CLUSTER_ID, 'icon-size', grow(['==', ['get', 'cluster_id'], id]) as never);
    }
  }, [map, styleVersion, hovered]);

  const note =
    'fixed bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised md:w-80';
  return (
    <>
      {enabled && query.isError ? (
        <p role="alert" className={note}>
          {t('photosMap.loadFailed')}
        </p>
      ) : null}
      <PhotoLightbox
        photos={photos}
        presentation="popover"
        anchor={anchor}
        index={open ? selectedIndex : null}
        onIndexChange={(index) => setSelected(index === null ? null : (photos[index]?.id ?? null))}
      />
    </>
  );
}

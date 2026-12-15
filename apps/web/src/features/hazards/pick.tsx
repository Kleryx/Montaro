'use client';

import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { MapContext } from '@/features/map/MapContext';

import type { HazardType } from './api';
import { HAZARD_ICON_SVG } from './hazardIcons';
import { type Snapped, snapToLine, type TrailLine } from './snap';

export type Position = [number, number];

interface PickValue {
  picking: boolean;
  setPicking: (value: boolean) => void;
  location: Position | null;
  setLocation: (value: Position | null) => void;
  /** The type chosen in the form, so the pin on the map shows its icon. */
  type: HazardType | null;
  setType: (value: HazardType | null) => void;
  /** On a trail page: puts a place on the trail (null when there is no trail to stick to). */
  snap: ((place: Position) => Snapped | null) | null;
}

const PickContext = createContext<PickValue | null>(null);

/**
 * Lets `HazardForm` (outside the map) and `HazardMapPicker` (inside a `MapView`) share the place
 * chosen on the map. Wrap both in it where the map shows the report form.
 */
export function HazardPickProvider({
  children,
  line = null,
}: {
  children: ReactNode;
  /** The trail of the page: the report's place then sticks to it (#1301). */
  line?: TrailLine | null;
}) {
  const [picking, setPicking] = useState(false);
  const [location, setLocation] = useState<Position | null>(null);
  const [type, setType] = useState<HazardType | null>(null);
  const snap = useMemo(
    () => (line && line.length > 0 ? (place: Position) => snapToLine(line, place) : null),
    [line],
  );
  const value = useMemo(
    () => ({ picking, setPicking, location, setLocation, type, setType, snap }),
    [picking, location, type, snap],
  );
  return <PickContext.Provider value={value}>{children}</PickContext.Provider>;
}

export function useHazardPick(): PickValue | null {
  return useContext(PickContext);
}

/** A generic pin while no type is chosen yet. */
const EMPTY_PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#B91C1C" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="4.5" fill="#fff"/></svg>';

function pinElement(type: HazardType | null): HTMLElement {
  const element = document.createElement('div');
  element.dataset.hazardPin = type ?? 'none';
  element.style.cssText =
    'width:40px;height:40px;cursor:grab;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));touch-action:none';
  const image = document.createElement('img');
  image.alt = '';
  image.width = 40;
  image.height = 40;
  image.draggable = false;
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    type ? HAZARD_ICON_SVG[type] : EMPTY_PIN_SVG,
  )}`;
  element.append(image);
  return element;
}

/**
 * The report's pin on a map (#1301): a click puts it there and it can be dragged. A place set from
 * elsewhere (the person's position, typed coordinates) moves the pin and brings it into view.
 */
export function useHazardPin(
  map: MapLibreMap | null,
  {
    active,
    location,
    type,
    snap = null,
    onChange,
  }: {
    active: boolean;
    location: Position | null;
    type: HazardType | null;
    snap?: ((place: Position) => Snapped | null) | null;
    onChange: (value: Position) => void;
  },
) {
  const markerRef = useRef<Marker | null>(null);
  const fromMap = useRef(false);
  const placeRef = useRef<Position | null>(location);
  // Every place set on the map goes through the trail snap when there is one.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = (place: Position) => onChange(snap?.(place)?.point ?? place);
  }, [onChange, snap]);

  // A click on the map sets the place while choosing is on.
  useEffect(() => {
    if (!map || !active) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    const onClick = (event: { lngLat: { lng: number; lat: number } }) => {
      fromMap.current = true;
      onChangeRef.current([event.lngLat.lng, event.lngLat.lat]);
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      canvas.style.cursor = '';
    };
  }, [map, active]);

  // The pin itself, recreated when the type (its icon) changes.
  const lng = location?.[0];
  const lat = location?.[1];
  const hasLocation = lng !== undefined && lat !== undefined;
  useEffect(() => {
    if (!map || !hasLocation) return;
    let cancelled = false;
    void import('maplibre-gl').then(({ Marker: MapMarker }) => {
      const place = placeRef.current;
      if (cancelled || !place) return;
      const marker = new MapMarker({ element: pinElement(type), draggable: true, anchor: 'center' })
        .setLngLat(place)
        .addTo(map);
      marker.on('dragend', () => {
        const { lng: x, lat: y } = marker.getLngLat();
        fromMap.current = true;
        onChangeRef.current([x, y]);
        // A snapped place equal to the last one changes nothing: put the pin back on it.
        const place = placeRef.current;
        if (place) marker.setLngLat(place);
      });
      markerRef.current = marker;
    });
    return () => {
      cancelled = true;
      markerRef.current?.remove();
      markerRef.current = null;
    };
  }, [map, hasLocation, type]);

  // Keeps the pin on the place; a place that did not come from the map is brought into view.
  useEffect(() => {
    if (!map || lng === undefined || lat === undefined) return;
    placeRef.current = [lng, lat];
    markerRef.current?.setLngLat([lng, lat]);
    if (fromMap.current) {
      fromMap.current = false;
    } else {
      map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 14), duration: 600 });
    }
  }, [map, lng, lat]);
}

/**
 * Inside a `MapView` (the big map of /explore, the trail page's map): while the report form is
 * open, a click puts the report's pin, which can then be moved with another click or by dragging
 * it. On a trail page the pin always lands on the trail, at its point closest to the click.
 */
export function HazardMapPicker() {
  const pick = useContext(PickContext);
  const map = useContext(MapContext)?.map ?? null;
  const setLocation = pick?.setLocation;
  const picking = pick?.picking ?? false;
  const snap = pick?.snap ?? null;
  useHazardPin(map, {
    active: picking,
    location: picking ? (pick?.location ?? null) : null,
    type: pick?.type ?? null,
    snap,
    onChange: (value) => setLocation?.(value),
  });
  return null;
}

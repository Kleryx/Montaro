'use client';

import type { Marker } from 'maplibre-gl';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

import { MapContext } from '@/features/map/MapContext';

export type Position = [number, number];

interface PickValue {
  picking: boolean;
  setPicking: (value: boolean) => void;
  location: Position | null;
  setLocation: (value: Position | null) => void;
}

const PickContext = createContext<PickValue | null>(null);

/**
 * Lets `HazardForm` (outside the map) and `HazardMapPicker` (inside a `MapView`) share the place
 * chosen with a click on the map. Wrap both in it where the map shows the report form.
 */
export function HazardPickProvider({ children }: { children: ReactNode }) {
  const [picking, setPicking] = useState(false);
  const [location, setLocation] = useState<Position | null>(null);
  const value = useMemo(
    () => ({ picking, setPicking, location, setLocation }),
    [picking, location],
  );
  return <PickContext.Provider value={value}>{children}</PickContext.Provider>;
}

export function useHazardPick(): PickValue | null {
  return useContext(PickContext);
}

/** Inside a `MapView`: a click on the map sets the place of the report while picking is on. */
export function HazardMapPicker() {
  const pick = useHazardPick();
  const map = useContext(MapContext)?.map ?? null;
  const picking = pick?.picking ?? false;
  const setLocation = pick?.setLocation;
  const setPicking = pick?.setPicking;
  const location = pick?.location ?? null;

  useEffect(() => {
    if (!map || !picking || !setLocation || !setPicking) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    const onClick = (event: { lngLat: { lng: number; lat: number } }) => {
      setLocation([event.lngLat.lng, event.lngLat.lat]);
      setPicking(false);
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      canvas.style.cursor = '';
    };
  }, [map, picking, setLocation, setPicking]);

  const lng = location?.[0];
  const lat = location?.[1];
  useEffect(() => {
    if (!map || lng === undefined || lat === undefined) return;
    let cancelled = false;
    let marker: Marker | null = null;
    void import('maplibre-gl').then(({ Marker: MapMarker }) => {
      if (cancelled) return;
      marker = new MapMarker({ color: '#8A4B08' }).setLngLat([lng, lat]).addTo(map);
    });
    return () => {
      cancelled = true;
      marker?.remove();
    };
  }, [map, lng, lat]);

  return null;
}

'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { useMap, useMapConfig } from '../map';
import { DaylightControl } from './DaylightControl';
import { readTerrainPreference, writeTerrainPreference } from './storage';

export const TERRAIN_SOURCE = 'terrain';
export const TERRAIN_EXAGGERATION = 1.3;
export const TERRAIN_PITCH = 60;
/** In 3D the map may tilt almost to the horizon (MapLibre's limit), at any zoom. */
const MAX_TERRAIN_PITCH = 85;
/**
 * In 3D every frame draws the terrain mesh, the hillshade and all layers draped over it, so the
 * cost grows with the pixel count. On dense (retina) screens the canvas is capped at this ratio
 * while the relief is on; in 2D the screen's own ratio comes back (#968).
 */
const TERRAIN_MAX_PIXEL_RATIO = 1.5;

/**
 * The „3D” map control: turns on the terrain (the `terrain` source, with the hillshade layers of
 * the style) and tilts the map; a second press goes back to 2D. Mount it as a child of `MapView`.
 * Under it sits the „Lumina zilei” control (#649), which moves the light on the relief.
 * `glass`: a 48×48 button for the white map-button column of a full-screen `MapView glass`.
 */
export function TerrainToggle({ glass = false }: { glass?: boolean }) {
  const t = useTranslations('map-terrain');
  const { map, styleVersion, reducedMotion } = useMap();
  const config = useMapConfig();
  const noteId = useId();
  const [enabled, setEnabled] = useState(readTerrainPreference);
  // The pitch last requested by this control; `null` until it has acted.
  const pitch = useRef<number | null>(null);

  const available = Boolean(config.data?.sources[TERRAIN_SOURCE]);
  const active = available && enabled;

  // A new style (first load, theme or language) drops the terrain, so it is applied again.
  useEffect(() => {
    if (!map || !available) return;
    const target = active ? TERRAIN_PITCH : 0;
    if (active) {
      map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: TERRAIN_EXAGGERATION });
      // Tilted, the far edge of the map data (a rectangle around Romania) would show as a cut;
      // a fog in the land colour fades the distance into a soft horizon instead.
      const land = map.getLayer('background')
        ? (map.getPaintProperty('background', 'background-color') as string | undefined)
        : undefined;
      const fog = typeof land === 'string' ? land : '#eef0ea';
      map.setSky({
        'sky-color': '#cfe3f2',
        'horizon-color': fog,
        'fog-color': fog,
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.8,
        'fog-ground-blend': 0.35,
        'atmosphere-blend': 0.6,
      });
    } else if (pitch.current !== null) {
      map.setTerrain(null);
      map.setSky({ 'fog-ground-blend': 1, 'horizon-fog-blend': 0, 'atmosphere-blend': 0 });
    }
    if (pitch.current !== target && (active || pitch.current !== null)) {
      // The first application (restoring a saved choice) and reduced motion are instant.
      const animate = !reducedMotion && pitch.current !== null;
      map.easeTo({ pitch: target, animate });
    }
    pitch.current = target;
    // Opened straight at a close zoom with 3D on, the map asked for no tiles until it was moved.
    // Once the sources are ready (the map goes idle), a move in place makes them load the view.
    if (active) map.once('idle', () => map.jumpTo({ center: map.getCenter() }));
  }, [map, styleVersion, available, active, reducedMotion]);

  // In 3D the canvas is drawn at a capped pixel ratio, which keeps the frame time low on retina.
  useEffect(() => {
    if (!map || !active) return;
    const device = window.devicePixelRatio || 1;
    if (device <= TERRAIN_MAX_PIXEL_RATIO) return;
    map.setPixelRatio(TERRAIN_MAX_PIXEL_RATIO);
    return () => map.setPixelRatio(device);
  }, [map, active]);

  // In 3D the map may tilt up to the horizon at any zoom; back in 2D the usual limit returns.
  useEffect(() => {
    if (!map || !active) return;
    map.setMaxPitch(MAX_TERRAIN_PITCH);
    return () => {
      map.setMaxPitch(TERRAIN_PITCH);
    };
  }, [map, active]);

  if (!map) return null;

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    writeTerrainPreference(next);
  };

  if (glass) {
    // Only the button: MapView puts it at the top of the white map-button column (#604). The
    // "unavailable" note opens to the left of the column.
    return (
      <>
        <div className="relative">
          {available ? null : (
            <p
              id={noteId}
              className="absolute top-0 right-full mr-2 w-44 rounded-control bg-surface px-3 py-2 text-xs text-text shadow-raised"
            >
              {t('unavailable')}
            </p>
          )}
          <button
            type="button"
            aria-label={t('toggle')}
            disabled={!available}
            aria-pressed={active}
            aria-describedby={available ? undefined : noteId}
            title={available ? t('toggle') : t('unavailable')}
            onClick={toggle}
            className="mt-press inline-flex size-12 items-center justify-center rounded-control text-sm font-bold hover:bg-surface-muted disabled:opacity-50 aria-pressed:bg-brand aria-pressed:text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span aria-hidden="true">{t('label3d')}</span>
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="absolute top-2 right-2 flex items-start gap-2">
      {available ? null : (
        <p
          id={noteId}
          className="max-w-44 rounded-md bg-surface px-2 py-1 text-xs text-text shadow-sm"
        >
          {t('unavailable')}
        </p>
      )}
      <button
        type="button"
        disabled={!available}
        aria-pressed={active}
        aria-label={t('toggle')}
        aria-describedby={available ? undefined : noteId}
        title={available ? t('toggle') : t('unavailable')}
        onClick={toggle}
        className={`mt-press inline-flex size-11 items-center justify-center rounded-full border-2 text-sm font-bold shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 ${
          active
            ? 'border-brand bg-brand text-on-brand'
            : 'border-border-strong bg-surface text-text hover:bg-surface-muted'
        }`}
      >
        <span aria-hidden="true">{t('label3d')}</span>
      </button>
      <DaylightControl />
    </div>
  );
}

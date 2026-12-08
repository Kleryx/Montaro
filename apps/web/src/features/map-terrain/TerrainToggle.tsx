'use client';

import { IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { glassToneClass, useGlassTone } from '@/components/glass';

import { useMap, useMapConfig } from '../map';
import { readTerrainPreference, writeTerrainPreference } from './storage';

export const TERRAIN_SOURCE = 'terrain';
export const TERRAIN_EXAGGERATION = 1.3;
export const TERRAIN_PITCH = 60;

/**
 * The „3D” map control: turns on the terrain (the `terrain` source, with the hillshade layers of
 * the style) and tilts the map; a second press goes back to 2D. Mount it as a child of `MapView`.
 * `glass`: a 48×48 clear-glass button for the `controls` column of a full-screen `MapView glass`.
 */
export function TerrainToggle({ glass = false }: { glass?: boolean }) {
  const t = useTranslations('map-terrain');
  const tone = useGlassTone();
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
    } else if (pitch.current !== null) {
      map.setTerrain(null);
    }
    if (pitch.current !== target && (active || pitch.current !== null)) {
      // The first application (restoring a saved choice) and reduced motion are instant.
      const animate = !reducedMotion && pitch.current !== null;
      map.easeTo({ pitch: target, animate });
    }
    pitch.current = target;
  }, [map, styleVersion, available, active, reducedMotion]);

  if (!map) return null;

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    writeTerrainPreference(next);
  };

  if (glass) {
    return (
      <div className="flex items-center gap-2">
        {available ? null : (
          <p
            id={noteId}
            className={`${glassToneClass(tone)} mt-glass-sheet max-w-44 rounded-2xl px-3 py-2 text-xs`}
          >
            {t('unavailable')}
          </p>
        )}
        <IconButton
          variant="glass"
          tone={tone}
          label={t('toggle')}
          icon={<span className="text-sm font-bold">{t('label3d')}</span>}
          disabled={!available}
          aria-pressed={active}
          aria-describedby={available ? undefined : noteId}
          title={available ? t('toggle') : t('unavailable')}
          onClick={toggle}
          className="mt-glass-item"
        />
      </div>
    );
  }

  return (
    <div className="absolute top-2 right-2 flex items-center gap-2">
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
    </div>
  );
}

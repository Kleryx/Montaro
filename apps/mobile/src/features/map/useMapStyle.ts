import type { MapLocale, MapTheme } from '@montaro/map-style';
import { useCallback, useEffect, useState } from 'react';

import type { Basemap } from './layerChoices';
import { MapUnavailableError, resolveMapStyle, type ResolvedMapStyle } from './styleCache';

export type MapStyleState =
  | { status: 'loading' }
  | { status: 'ready'; style: ResolvedMapStyle }
  | { status: 'error'; code: string };

/** Resolves the style file for the theme, language and layer groups; `reload` tries again. */
export function useMapStyle(
  theme: MapTheme,
  locale: MapLocale,
  enabledGroups: readonly string[] | undefined,
  terrain3d = false,
  basemap: Basemap = 'map',
): { state: MapStyleState; reload(): void } {
  const [state, setState] = useState<MapStyleState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const groupsKey = enabledGroups ? [...enabledGroups].sort().join(',') : '';

  useEffect(() => {
    let cancelled = false;
    // Keep the old map on screen while a layer toggle rebuilds the file.
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    resolveMapStyle({ theme, locale, terrain3d, basemap, ...(enabledGroups ? { enabledGroups } : {}) })
      .then((style) => {
        if (!cancelled) setState({ status: 'ready', style });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const code = error instanceof MapUnavailableError ? error.code : 'network_error';
        setState({ status: 'error', code });
      });
    return () => {
      cancelled = true;
    };
    // `enabledGroups` is compared by content through `groupsKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, locale, groupsKey, terrain3d, basemap, attempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);
  return { state, reload };
}

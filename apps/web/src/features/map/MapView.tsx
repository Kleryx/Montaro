'use client';

import './map.css';

import { buildStyle, type MapLocale } from '@montaro/map-style';
import { Button, Callout, GlassSurface } from '@montaro/ui';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { useLocale, useTranslations } from 'next-intl';
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { OfflineBanner } from '@/components/OfflineBanner';
import { useOnlineStatus } from '@/lib/online';

import { withDataVersion } from './config';
import { MapAttribution } from './MapAttribution';
import { MapContext, type MapContextValue } from './MapContext';
import { MapControls, type MapOverview } from './MapControls';
import { useMapStyleTheme, useReducedMotion } from './preferences';
import { ScaleBar } from './ScaleBar';
import { formatMapHash, parseMapHash } from './url';
import { useMapConfig } from './useMapConfig';
import { hasWebGL } from './webgl';
import { enableTrackpadPan } from './trackpadPan';
import { enableMiddleDragRotate } from './middleDragRotate';
import { BOUNDS_MARGIN_LAT, BOUNDS_MARGIN_LON, countryViewBounds } from './countryView';

/** Pixels moved by one arrow key press. */
const PAN_STEP = 100;

type Status = 'loading' | 'ready' | 'error' | 'no-webgl';

/** The source every view needs: without it the map is only a white background (#1022). */
const BASE_SOURCE = 'basemap';
/**
 * Automatic new tries when the base map does not answer. The tile server sleeps on the free plan and
 * its first answers after a pause can fail while it starts (#1022); after these, the error shows.
 */
const BASE_RETRY_DELAYS_MS = [3_000, 10_000, 20_000];

/** State of the base map source: waiting, loaded, or failed. */
type BaseState = 'pending' | 'ok' | 'failed';

export interface MapViewProps {
  /** Keeps `#map=<zoom>/<lat>/<lon>` in the URL in sync with the camera. */
  syncUrl?: boolean;
  /** Sizes the map; it fills its container by default. */
  className?: string;
  /** Buttons in the top-right corner (e.g. the layers button), shown once the map is ready. */
  controls?: ReactNode;
  /** Feature components that use `useMap`, `useMapLayer`, `useMapClick` or `useMapHover`. */
  children?: ReactNode;
  /**
   * Full-screen map with floating opaque chrome: `controls` and the map buttons share one
   * column, placed by `controlsClassName`; the attribution and the scale go where
   * `infoClassName` says.
   */
  glass?: boolean;
  controlsClassName?: string;
  infoClassName?: string;
  /** The four-corners button fits this instead of the whole country. */
  overview?: MapOverview;
}

function toLocale(locale: string): MapLocale {
  return locale === 'en' ? 'en' : 'ro';
}

/** The Muntaro map: MapLibre GL with the Outdoor style in the app theme and language. */
export function MapView({
  syncUrl = false,
  className,
  controls,
  children,
  glass = false,
  controlsClassName = 'absolute top-2 right-2',
  infoClassName = 'absolute bottom-2 left-2',
  overview,
}: MapViewProps) {
  const t = useTranslations('map');
  const locale = toLocale(useLocale());
  const theme = useMapStyleTheme();
  const reducedMotion = useReducedMotion();
  const online = useOnlineStatus();
  const config = useMapConfig();
  const hintId = useId();

  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  const [base, setBase] = useState<BaseState>('pending');
  const [autoRetries, setAutoRetries] = useState(0);

  const style = useMemo<StyleSpecification | null>(
    () =>
      config.data
        ? (buildStyle({
            theme,
            locale,
            config: withDataVersion(config.data),
          }) as StyleSpecification)
        : null,
    [config.data, theme, locale],
  );
  const styleRef = useRef(style);
  styleRef.current = style;
  const appliedStyle = useRef<StyleSpecification | null>(null);
  const motionRef = useRef(reducedMotion);
  motionRef.current = reducedMotion;
  const maxBounds = config.data?.max_bounds;
  const hasStyle = style !== null;

  // Creates the map once the configuration is here; `attempt` recreates it after a failed style load.
  useEffect(() => {
    const container = containerRef.current;
    const initialStyle = styleRef.current;
    if (!container || !initialStyle || !maxBounds) return;
    if (!hasWebGL()) {
      setStatus('no-webgl');
      return;
    }
    setStatus('loading');
    // A style without the base map (no `basemap` in the configuration) has nothing to wait for.
    const hasBase = Boolean(initialStyle.sources?.[BASE_SOURCE]);
    setBase(hasBase ? 'pending' : 'ok');
    let cancelled = false;
    let instance: MapLibreMap | null = null;
    let loaded = false;
    let baseLoaded = !hasBase;
    let stopTrackpadPan: (() => void) | null = null;
    let stopMiddleRotate: (() => void) | null = null;

    void import('maplibre-gl').then(({ Map }) => {
      if (cancelled) return;
      const camera = syncUrl ? parseMapHash(window.location.hash) : null;
      const [west, south, east, north] = maxBounds;
      try {
        instance = new Map({
          container,
          style: initialStyle,
          // Room around the country, so the whole of Romania fits with a margin and the map can
          // zoom out a little; outside the border only the relief image is drawn.
          maxBounds: [
            [west - BOUNDS_MARGIN_LON, south - BOUNDS_MARGIN_LAT],
            [east + BOUNDS_MARGIN_LON, north + BOUNDS_MARGIN_LAT],
          ],
          ...(camera
            ? { center: camera.center, zoom: camera.zoom }
            : {
                // `max_bounds` has a margin around the border; the first view frames the country itself.
                bounds: countryViewBounds(maxBounds),
                fitBoundsOptions: { padding: 0 },
              }),
          attributionControl: false,
          keyboard: false,
          fadeDuration: motionRef.current ? 0 : 300,
          // In 3D, a tilted view needs many more tiles (and DEM tiles) in view; a larger cache
          // avoids re-decoding them on every pan (#968).
          maxTileCacheSize: 256,
        });
      } catch {
        setStatus('no-webgl');
        return;
      }
      appliedStyle.current = initialStyle;
      const created = instance;
      // No zooming out past the view that frames the whole country.
      const countryView = created.cameraForBounds(countryViewBounds(maxBounds), { padding: 0 });
      if (countryView?.zoom !== undefined) created.setMinZoom(countryView.zoom);
      created.on('style.load', () => {
        loaded = true;
        setStyleVersion((version) => version + 1);
        setStatus('ready');
      });
      // The base map answered: its description (TileJSON) arrived. Only `metadata` says so:
      // after a failed request MapLibre also marks the source as loaded (`isSourceLoaded`).
      created.on('sourcedata', (event) => {
        if (baseLoaded || event.sourceId !== BASE_SOURCE) return;
        if (event.sourceDataType === 'metadata') {
          baseLoaded = true;
          setBase('ok');
        }
      });
      // Only an error of the style itself (its JSON, the sprite, an invalid expression) is fatal
      // before `style.load`. An error of a source (a tile or a TileJSON that fails while the style
      // is still loading, e.g. an optional layer) is not: it must not replace the map with the
      // error. The base map is the exception: if it fails before it ever loaded, the map would stay
      // white (#1022), so it goes through the automatic tries and then shows the error (#1184).
      // The errors of a map already removed (a new try, leaving the page) are ignored.
      created.on('error', (event) => {
        if (cancelled) return;
        const sourceId = (event as { sourceId?: string }).sourceId;
        if (sourceId) {
          if (!baseLoaded && sourceId === BASE_SOURCE) setBase('failed');
          return;
        }
        if (!loaded) setStatus('error');
      });
      if (syncUrl) {
        // Only on the page that holds the map: a move that ends after a click to another page
        // would otherwise write `#map=…` onto that page's address.
        const mapPath = window.location.pathname;
        created.on('moveend', () => {
          if (cancelled || window.location.pathname !== mapPath) return;
          const center = created.getCenter();
          const hash = formatMapHash(window.location.hash, {
            zoom: created.getZoom(),
            center: [center.lng, center.lat],
          });
          window.history.replaceState(window.history.state, '', hash);
        });
      }
      stopTrackpadPan = enableTrackpadPan(created);
      stopMiddleRotate = enableMiddleDragRotate(created);
      setMap(created);
    });

    return () => {
      cancelled = true;
      stopTrackpadPan?.();
      stopMiddleRotate?.();
      instance?.remove();
      appliedStyle.current = null;
      setMap(null);
      setStyleVersion(0);
    };
    // The style is read from a ref: a new theme or language changes it with `setStyle`, below.
  }, [hasStyle, maxBounds, attempt, syncUrl]);

  // A new theme or language: a full style reload, after which `useMapLayer` adds its layers again.
  useEffect(() => {
    if (!map || !style || appliedStyle.current === style) return;
    appliedStyle.current = style;
    // With the 3D relief on, MapLibre drew the terrain in the frame between the old and the new
    // style, before the new style had a projection, and the map crashed (`shaderPreludeCode`).
    // The relief is turned off here; `TerrainToggle` turns it on again after `style.load`.
    if (map.getTerrain()) map.setTerrain(null);
    map.setStyle(style, { diff: false });
  }, [map, style]);

  // A failed background refetch keeps the configuration already loaded.
  const configFailed = config.isError && !config.data;
  const retry = useCallback(() => {
    if (configFailed) void config.refetch();
    else {
      // Asked by the person: a new round of automatic tries if the base map fails again.
      setAutoRetries(0);
      setAttempt((value) => value + 1);
    }
  }, [config, configFailed]);

  // The base map did not answer: the map is created again after a pause, a few times, while the
  // tile server starts. Meanwhile the page says the map is loading; only then the error shows.
  const baseRetrying = base === 'failed' && autoRetries < BASE_RETRY_DELAYS_MS.length;
  useEffect(() => {
    if (!baseRetrying) return;
    const timer = setTimeout(() => {
      setAutoRetries((value) => value + 1);
      setAttempt((value) => value + 1);
    }, BASE_RETRY_DELAYS_MS[autoRetries]);
    return () => clearTimeout(timer);
  }, [baseRetrying, autoRetries]);
  // Once the base map loads, a later failure (a new theme, a new try) starts with all tries again.
  useEffect(() => {
    if (base === 'ok') setAutoRetries(0);
  }, [base]);

  // Back online after a failure: try again.
  const failed = configFailed || status === 'error' || (base === 'failed' && !baseRetrying);
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && failed) retry();
    wasOnline.current = online;
  }, [online, failed, retry]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!map || event.target !== event.currentTarget) return;
    const animate = !reducedMotion;
    const pan: Record<string, [number, number]> = {
      ArrowUp: [0, -PAN_STEP],
      ArrowDown: [0, PAN_STEP],
      ArrowLeft: [-PAN_STEP, 0],
      ArrowRight: [PAN_STEP, 0],
    };
    const offset = pan[event.key];
    if (offset) map.panBy(offset, { animate });
    else if (event.key === '+' || event.key === '=') map.zoomIn({ animate });
    else if (event.key === '-' || event.key === '_') map.zoomOut({ animate });
    else return;
    event.preventDefault();
  };

  const context = useMemo<MapContextValue>(
    () => ({ map, styleVersion, reducedMotion }),
    [map, styleVersion, reducedMotion],
  );

  let overlay: ReactNode = null;
  if (status === 'no-webgl') {
    overlay = <Callout variant="warning" title={t('errors.webgl')} />;
  } else if (failed && !online) {
    overlay = <OfflineBanner />;
  } else if (failed) {
    overlay = (
      <div className="space-y-3">
        <Callout variant="critical" title={t('errors.load')} />
        <Button onClick={retry}>{t('retry')}</Button>
      </div>
    );
  } else if (status !== 'ready' || base !== 'ok') {
    overlay = <p role="status">{t('loading')}</p>;
  }

  return (
    <MapContext.Provider value={context}>
      {/* The map is focusable and handles its own keys, like MapLibre's own canvas container. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        role="region"
        aria-label={t('label')}
        aria-describedby={hintId}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        onKeyDown={onKeyDown}
        className={`relative h-full min-h-64 w-full overflow-hidden bg-surface-muted ${glass ? '' : 'rounded-md'} ${className ?? ''}`}
      >
        <p id={hintId} className="sr-only">
          {t('keyboardHint')}
        </p>
        <div ref={containerRef} className="absolute inset-0" />
        {overlay ? (
          <div className="absolute inset-0 flex items-center justify-center p-4 text-center">
            <div className="max-w-sm">{overlay}</div>
          </div>
        ) : null}
        {status === 'ready' && glass ? (
          <>
            {/* The map buttons in one column (#604), in three groups: the page's own (the view), zoom
                (with the whole country), then north and my location. */}
            <div className={`flex flex-col gap-2 ${controlsClassName}`}>
              {controls ? <GlassSurface className="flex flex-col items-center gap-1 p-1">{controls}</GlassSurface> : null}
              <GlassSurface className="flex flex-col items-center gap-1 p-1">
                <MapControls glass part="zoom" overview={overview} />
              </GlassSurface>
              <GlassSurface className="flex flex-col items-center gap-1 p-1">
                <MapControls glass part="rest" overview={overview} />
              </GlassSurface>
            </div>
            <div className={`flex flex-col items-start gap-2 ${infoClassName}`}>
              {config.data ? <MapAttribution texts={config.data.attribution} glass /> : null}
              <ScaleBar />
            </div>
            {children}
          </>
        ) : status === 'ready' ? (
          <>
            {controls ? (
              <div className="absolute top-2 right-2 flex flex-col items-end gap-2">{controls}</div>
            ) : null}
            <div className="absolute right-2 bottom-2 flex flex-col items-end gap-2">
              <MapControls overview={overview} />
              {config.data ? <MapAttribution texts={config.data.attribution} /> : null}
            </div>
            <div className="absolute bottom-2 left-2">
              <ScaleBar />
            </div>
            {children}
          </>
        ) : null}
      </div>
    </MapContext.Provider>
  );
}

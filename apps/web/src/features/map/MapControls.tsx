'use client';

import { IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { Marker } from 'maplibre-gl';
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { CompassIcon, LocateIcon, MinusIcon, PlusIcon } from './icons';
import { BOUNDS_MARGIN_LAT, BOUNDS_MARGIN_LON, countryViewBounds } from './countryView';
import { useMap } from './MapContext';

const LOCATE_ZOOM = 14;
const PERMISSION_DENIED = 1;

type LocateError = 'denied' | 'unavailable';

/**
 * The "you are here" dot (#1083): blue with a white edge and a soft halo, so it reads on every map
 * style. The halo pulses only when motion is allowed. Built as a DOM element for a MapLibre Marker.
 */
function positionElement(label: string): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', label);
  root.title = label;
  root.className = 'pointer-events-none relative flex size-7 items-center justify-center';
  root.innerHTML =
    '<span class="absolute inset-0 rounded-full bg-[#1a73e8]/25"></span>' +
    '<span class="absolute inset-0 rounded-full bg-[#1a73e8]/30 motion-safe:animate-ping motion-reduce:hidden"></span>' +
    '<span class="relative size-4 rounded-full border-[3px] border-white bg-[#1a73e8] shadow-[0_1px_4px_rgba(0,0,0,0.45)]"></span>';
  return root;
}

const buttonClass = 'bg-surface shadow-sm';

/**
 * Zoom, location and compass, stacked in the bottom-right corner (44×44 px targets). `glass`: the
 * 48×48 buttons of the full-screen map, without their own surface (MapView groups them).
 */
/** What the four-corners button shows instead of the whole country: e.g. every tour on the map. */
export interface MapOverview {
  bounds: [[number, number], [number, number]];
  label: string;
  padding?: number;
  maxZoom?: number;
}

export function MapControls({
  glass = false,
  part = 'all',
  overview,
}: {
  glass?: boolean;
  overview?: MapOverview;
  /** In the glass column, zoom (+, − and the whole country) sits in its own group: `zoom` or `rest`. */
  part?: 'all' | 'zoom' | 'rest';
}) {
  const t = useTranslations('map');
  const { map, reducedMotion } = useMap();
  const [bearing, setBearing] = useState(0);
  const [locateError, setLocateError] = useState<LocateError | null>(null);
  const marker = useRef<Marker | null>(null);
  /** The running `watchPosition`, so the dot keeps following the device after the first fix. */
  const watchId = useRef<number | null>(null);
  const lastPosition = useRef<[number, number] | null>(null);

  // The dot and the location watch leave the map with the controls.
  useEffect(
    () => () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
      lastPosition.current = null;
      marker.current?.remove();
      marker.current = null;
    },
    [map],
  );

  useEffect(() => {
    if (!map) return;
    const update = () => setBearing(map.getBearing());
    update();
    map.on('rotate', update);
    return () => {
      map.off('rotate', update);
    };
  }, [map]);

  if (!map) return null;
  const animate = !reducedMotion;

  // The permission is asked only here, when the button is pressed. The position stays in the browser.
  // After the first fix the browser keeps sending new positions (watchPosition), and the dot moves
  // with them; the map recentres only on a button press, so panning away is never undone.
  const centreOn = ([longitude, latitude]: [number, number]) =>
    map.easeTo({
      center: [longitude, latitude],
      zoom: Math.max(map.getZoom(), LOCATE_ZOOM),
      animate,
    });

  const drawDot = ([longitude, latitude]: [number, number]) => {
    // Only drawn here, in the browser: the position is never sent anywhere.
    if (marker.current) {
      marker.current.setLngLat([longitude, latitude]);
      return;
    }
    const label = t('location.here');
    void import('maplibre-gl').then(({ Marker: MapMarker }) => {
      const at = lastPosition.current ?? [longitude, latitude];
      if (marker.current) {
        marker.current.setLngLat(at);
        return;
      }
      marker.current = new MapMarker({ element: positionElement(label) }).setLngLat(at).addTo(map);
    });
  };

  const locate = () => {
    setLocateError(null);
    if (!('geolocation' in navigator)) {
      setLocateError('unavailable');
      return;
    }
    if (watchId.current !== null) {
      if (lastPosition.current) centreOn(lastPosition.current);
      return;
    }
    let first = true;
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        const at: [number, number] = [position.coords.longitude, position.coords.latitude];
        lastPosition.current = at;
        setLocateError(null);
        drawDot(at);
        if (first) {
          first = false;
          centreOn(at);
        }
      },
      (error) => {
        if (error.code === PERMISSION_DENIED) {
          if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
          watchId.current = null;
          setLocateError('denied');
          return;
        }
        // A lost fix keeps the watch running; the error shows only while there is no position yet.
        if (!lastPosition.current) setLocateError('unavailable');
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 },
    );
  };

  // Back to the same view the map opens on. `maxBounds` holds the configured bounds plus a margin.
  const showCountry = () => {
    if (overview) {
      map.fitBounds(overview.bounds, {
        padding: overview.padding ?? 56,
        maxZoom: overview.maxZoom ?? 12,
        bearing: 0,
        animate,
      });
      return;
    }
    const bounds = map.getMaxBounds();
    if (!bounds) return;
    const box: [number, number, number, number] = [
      bounds.getWest() + BOUNDS_MARGIN_LON,
      bounds.getSouth() + BOUNDS_MARGIN_LAT,
      bounds.getEast() - BOUNDS_MARGIN_LON,
      bounds.getNorth() - BOUNDS_MARGIN_LAT,
    ];
    map.fitBounds(countryViewBounds(box), { padding: 0, bearing: 0, pitch: 0, animate });
  };

  const error = locateError ? (
    <p
      role="alert"
      className={
        glass
          ? 'rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised'
          : 'max-w-60 rounded-md bg-surface px-3 py-2 text-sm text-text shadow-sm'
      }
    >
      {t(locateError === 'denied' ? 'location.denied' : 'location.unavailable')}
    </p>
  ) : null;

  if (glass) {
    // The buttons only: MapView puts them in one white column with the other map buttons (#604).
    // A location error opens to the left of the column.
    const zoomButtons = [
      { label: t('controls.zoomIn'), icon: <PlusIcon />, onClick: () => map.zoomIn({ animate }) },
      { label: t('controls.zoomOut'), icon: <MinusIcon />, onClick: () => map.zoomOut({ animate }) },
      { label: (overview?.label ?? t('controls.wholeCountry')), icon: <WholeCountryIcon />, onClick: showCountry },
    ];
    const otherButtons = [
      {
        label: t('controls.compass'),
        icon: <CompassIcon bearing={bearing} />,
        onClick: () => map.resetNorthPitch({ animate }),
      },
      { label: t('controls.locate'), icon: <LocateIcon />, onClick: locate },
    ];
    const buttons =
      part === 'zoom' ? zoomButtons : part === 'rest' ? otherButtons : [...zoomButtons, ...otherButtons];
    return (
      <div role="group" aria-label={t('controls.label')} className="relative flex flex-col">
        {error && part !== 'zoom' ? <div className="absolute top-0 right-full mr-2 w-60">{error}</div> : null}
        {buttons.map((button) => (
          <Fragment key={button.label}>
            <button
              type="button"
              aria-label={button.label}
              title={button.label}
              className="mt-press inline-flex size-11 items-center justify-center rounded-lg hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              onClick={button.onClick}
            >
              <span aria-hidden="true" className="inline-flex">
                {button.icon}
              </span>
            </button>
          </Fragment>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {error}
      <div role="group" aria-label={t('controls.label')} className="flex flex-col gap-2">
        <IconButton
          label={t('controls.compass')}
          icon={<CompassIcon bearing={bearing} />}
          className={buttonClass}
          onClick={() => map.resetNorthPitch({ animate })}
        />
        <IconButton
          label={t('controls.locate')}
          icon={<LocateIcon />}
          className={buttonClass}
          onClick={locate}
        />
        <IconButton
          label={t('controls.zoomIn')}
          icon={<PlusIcon />}
          className={buttonClass}
          onClick={() => map.zoomIn({ animate })}
        />
        <IconButton
          label={t('controls.zoomOut')}
          icon={<MinusIcon />}
          className={buttonClass}
          onClick={() => map.zoomOut({ animate })}
        />
        <IconButton
          label={(overview?.label ?? t('controls.wholeCountry'))}
          icon={<WholeCountryIcon />}
          className={buttonClass}
          onClick={showCountry}
        />
      </div>
    </div>
  );
}

const iconProps = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** „Toată țara”: four corner brackets pointing outwards (expand). */
function WholeCountryIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5" />
    </svg>
  );
}

function EnterFullscreenIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  );
}

function ExitFullscreenIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
    </svg>
  );
}

const subscribeFullscreen = (onChange: () => void) => {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
};
const isFullscreen = () => document.fullscreenElement !== null;
/** True while any element is on the full screen (the map of a page, via `FullscreenButton`). */
export function useIsFullscreen(): boolean {
  return useSyncExternalStore(subscribeFullscreen, isFullscreen, () => false);
}
const supportsFullscreen = () => document.fullscreenEnabled === true;

/**
 * „Ecran complet”: puts the map itself (the element that holds it and its overlays, not the page
 * header) on the screen, like the trail map (#1458); Esc or the same button leaves. Hidden where the browser has no Fullscreen API (e.g. Safari on iPhone). The map is
 * resized on every `fullscreenchange`; an error of the API is shown, not swallowed.
 */
export function FullscreenButton() {
  const t = useTranslations('map');
  const { map } = useMap();
  const [error, setError] = useState<string | null>(null);
  const supported = useSyncExternalStore(() => () => {}, supportsFullscreen, () => false);
  const active = useIsFullscreen();
  const mapElement = map?.getContainer().parentElement ?? null;

  useEffect(() => {
    if (!map) return;
    // The layout settles after the event, so the map is resized now and on the next frame.
    const resize = () => {
      setError(null);
      map.resize();
      requestAnimationFrame(() => map.resize());
    };
    document.addEventListener('fullscreenchange', resize);
    return () => document.removeEventListener('fullscreenchange', resize);
  }, [map]);

  if (!supported || !mapElement) return null;

  const toggle = () => {
    setError(null);
    const request = document.fullscreenElement
      ? document.exitFullscreen()
      : mapElement.requestFullscreen();
    request.catch((reason: unknown) => {
      const detail = reason instanceof Error && reason.message ? reason.message : null;
      setError(detail ? `${t('fullscreen.error')} (${detail})` : t('fullscreen.error'));
    });
  };

  const label = active ? t('fullscreen.exit') : t('fullscreen.enter');
  return (
    <div className="relative">
      {error ? (
        <p
          role="alert"
          className="absolute top-0 right-full mr-2 w-60 rounded-control bg-surface px-3 py-2 text-sm text-text shadow-raised"
        >
          {error}
        </p>
      ) : null}
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={active}
        className="mt-press inline-flex size-12 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        onClick={toggle}
      >
        <span aria-hidden="true" className="inline-flex">
          {active ? <ExitFullscreenIcon /> : <EnterFullscreenIcon />}
        </span>
      </button>
    </div>
  );
}

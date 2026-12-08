'use client';

import { GlassSurface, IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { glassToneClass, useGlassTone } from '@/components/glass';

import { CompassIcon, LocateIcon, MinusIcon, PlusIcon } from './icons';
import { useMap } from './MapContext';

const LOCATE_ZOOM = 14;
const PERMISSION_DENIED = 1;

type LocateError = 'denied' | 'unavailable';

const buttonClass = 'bg-surface shadow-sm';

/**
 * Zoom, location and compass, stacked in the bottom-right corner (44×44 px targets). `glass`: the
 * 48×48 clear-glass buttons of the full-screen map, with zoom in and out in one pill.
 */
export function MapControls({ glass = false }: { glass?: boolean }) {
  const t = useTranslations('map');
  const tone = useGlassTone();
  const { map, reducedMotion } = useMap();
  const [bearing, setBearing] = useState(0);
  const [locateError, setLocateError] = useState<LocateError | null>(null);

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
  const locate = () => {
    setLocateError(null);
    if (!('geolocation' in navigator)) {
      setLocateError('unavailable');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { longitude, latitude } = position.coords;
        map.easeTo({
          center: [longitude, latitude],
          zoom: Math.max(map.getZoom(), LOCATE_ZOOM),
          animate,
        });
      },
      (error) => setLocateError(error.code === PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const error = locateError ? (
    <p
      role="alert"
      className={
        glass
          ? `${glassToneClass(tone)} mt-glass-sheet max-w-60 rounded-2xl px-3 py-2 text-sm`
          : 'max-w-60 rounded-md bg-surface px-3 py-2 text-sm text-text shadow-sm'
      }
    >
      {t(locateError === 'denied' ? 'location.denied' : 'location.unavailable')}
    </p>
  ) : null;

  if (glass) {
    const zoomClass =
      'mt-press inline-flex size-12 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
    return (
      <div className="flex flex-col items-end gap-2.5">
        {error}
        <div role="group" aria-label={t('controls.label')} className="flex flex-col gap-2.5">
          <GlassSurface tone={tone} className="flex w-12 flex-col rounded-3xl">
            <button
              type="button"
              aria-label={t('controls.zoomIn')}
              title={t('controls.zoomIn')}
              className={zoomClass}
              onClick={() => map.zoomIn({ animate })}
            >
              <span aria-hidden="true" className="inline-flex">
                <PlusIcon />
              </span>
            </button>
            <span aria-hidden="true" className="mt-glass-divider mx-3 h-px" />
            <button
              type="button"
              aria-label={t('controls.zoomOut')}
              title={t('controls.zoomOut')}
              className={zoomClass}
              onClick={() => map.zoomOut({ animate })}
            >
              <span aria-hidden="true" className="inline-flex">
                <MinusIcon />
              </span>
            </button>
          </GlassSurface>
          <IconButton
            variant="glass"
            tone={tone}
            label={t('controls.compass')}
            icon={<CompassIcon bearing={bearing} />}
            onClick={() => map.resetNorthPitch({ animate })}
          />
          <IconButton
            variant="glass"
            tone={tone}
            label={t('controls.locate')}
            icon={<LocateIcon />}
            onClick={locate}
          />
        </div>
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
      </div>
    </div>
  );
}

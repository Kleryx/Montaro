'use client';

import { IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { CompassIcon, LocateIcon, MinusIcon, PlusIcon } from './icons';
import { useMap } from './MapContext';

const LOCATE_ZOOM = 14;
const PERMISSION_DENIED = 1;

type LocateError = 'denied' | 'unavailable';

const buttonClass = 'bg-surface shadow-sm';

/** Zoom, location and compass, stacked in the bottom-right corner (44×44 px targets). */
export function MapControls() {
  const t = useTranslations('map');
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

  return (
    <div className="flex flex-col items-end gap-2">
      {locateError ? (
        <p
          role="alert"
          className="max-w-60 rounded-md bg-surface px-3 py-2 text-sm text-text shadow-sm"
        >
          {t(locateError === 'denied' ? 'location.denied' : 'location.unavailable')}
        </p>
      ) : null}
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

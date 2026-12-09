'use client';

import { IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { Fragment, useEffect, useState } from 'react';

import { CompassIcon, LocateIcon, MinusIcon, PlusIcon } from './icons';
import { useMap } from './MapContext';

const LOCATE_ZOOM = 14;
const PERMISSION_DENIED = 1;

type LocateError = 'denied' | 'unavailable';

const buttonClass = 'bg-surface shadow-sm';

/**
 * Zoom, location and compass, stacked in the bottom-right corner (44×44 px targets). `glass`: the
 * 48×48 buttons of the full-screen map, without their own surface (MapView groups them).
 */
export function MapControls({ glass = false }: { glass?: boolean }) {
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
    const buttons = [
      { label: t('controls.zoomIn'), icon: <PlusIcon />, onClick: () => map.zoomIn({ animate }) },
      { label: t('controls.zoomOut'), icon: <MinusIcon />, onClick: () => map.zoomOut({ animate }) },
      {
        label: t('controls.compass'),
        icon: <CompassIcon bearing={bearing} />,
        onClick: () => map.resetNorthPitch({ animate }),
      },
      { label: t('controls.locate'), icon: <LocateIcon />, onClick: locate },
    ];
    return (
      <div role="group" aria-label={t('controls.label')} className="relative flex flex-col">
        {error ? <div className="absolute top-0 right-full mr-2 w-60">{error}</div> : null}
        {buttons.map((button, index) => (
          <Fragment key={button.label}>
            {index > 0 ? <span aria-hidden="true" className="mx-2.5 h-px bg-border" /> : null}
            <button
              type="button"
              aria-label={button.label}
              title={button.label}
              className="mt-press inline-flex size-12 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
      </div>
    </div>
  );
}

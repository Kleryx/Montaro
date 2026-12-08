'use client';

import { Button, Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { MapView } from '@/features/map';
import { useReducedMotion } from '@/features/map/preferences';

import { type FlyoverPath, flyoverDurationMs } from './flyover';
import { FlyoverScene, type FlyoverStatus } from './FlyoverScene';

export interface FlyoverPlayerProps {
  parts: readonly (readonly (readonly number[])[])[];
  path: FlyoverPath;
}

const RUNNING: readonly FlyoverStatus[] = ['loading', 'playing', 'paused'];

/**
 * The 3D map and its controls (Pause/Resume, Stop) with a text progress for screen readers. Any
 * interaction with the map (drag, scroll, a key) stops the animation.
 */
export function FlyoverPlayer({ parts, path }: FlyoverPlayerProps) {
  const t = useTranslations('map-flyover');
  const format = useFormatter();
  const reducedMotion = useReducedMotion();
  const [status, setStatus] = useState<FlyoverStatus>('loading');
  // Tenths of a kilometre: the text (and the live region) changes only when this does.
  const [tenths, setTenths] = useState(0);
  const durationMs = useMemo(() => flyoverDurationMs(path.length), [path.length]);

  const stop = useCallback(() => {
    setStatus((current) => (RUNNING.includes(current) ? 'stopped' : current));
  }, []);

  // Turning on reduced motion while the preview runs stops it.
  useEffect(() => {
    if (reducedMotion) stop();
  }, [reducedMotion, stop]);

  const onReady = useCallback((hasTerrain: boolean) => {
    setStatus((current) => {
      if (!hasTerrain) return 'unavailable';
      return current === 'loading' ? 'playing' : current;
    });
  }, []);
  const onProgress = useCallback((distance: number) => {
    setTenths(Math.floor(distance / 100));
  }, []);
  const onFinish = useCallback(() => setStatus('finished'), []);

  const km = (value: number) =>
    format.number(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const totalTenths = Math.round(path.length / 100);
  const progress = t('progress', {
    current: km(Math.min(tenths, totalTenths) / 10),
    total: km(totalTenths / 10),
  });

  let note: string | null = null;
  if (status === 'loading') note = t('loading');
  else if (status === 'stopped') note = t('stopped');
  else if (status === 'finished') note = t('finished');

  return (
    <div className="flex flex-col gap-3">
      {status === 'unavailable' ? <Callout variant="warning" title={t('unavailable')} /> : null}
      <div
        data-testid="flyover-map"
        className="h-[50dvh] min-h-64"
        onPointerDownCapture={stop}
        onWheelCapture={stop}
        onKeyDownCapture={stop}
        onTouchStartCapture={stop}
      >
        <MapView className="h-full">
          <FlyoverScene
            parts={parts}
            path={path}
            durationMs={durationMs}
            status={status}
            onReady={onReady}
            onProgress={onProgress}
            onFinish={onFinish}
          />
        </MapView>
      </div>
      <p className="text-sm text-text-muted">{t('hint')}</p>
      <p aria-live="polite" className="font-medium">
        {progress}
      </p>
      {note ? <p className="text-sm">{note}</p> : null}
      {status === 'playing' || status === 'paused' ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => setStatus(status === 'playing' ? 'paused' : 'playing')}
          >
            {status === 'playing' ? t('pause') : t('resume')}
          </Button>
          <Button variant="secondary" onClick={stop}>
            {t('stop')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

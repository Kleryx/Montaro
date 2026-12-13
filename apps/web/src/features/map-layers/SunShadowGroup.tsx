'use client';

import { Input, Slider, Switch } from '@montaro/ui';

import { LayerThumb } from './LayerPreview';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { useMap } from '@/features/map';
import { SHADOW_MIN_ZOOM, STEP_MINUTES, type SunShadowState } from '@/features/map-terrain';

const TIME_ZONE = 'Europe/Bucharest';

/** Whether the map is zoomed in enough for the shade to be drawn. */
function useCloseEnough(): boolean {
  const { map } = useMap();
  const [close, setClose] = useState(true);
  useEffect(() => {
    if (!map) return;
    const update = () => setClose(map.getZoom() >= SHADOW_MIN_ZOOM);
    update();
    map.on('zoomend', update);
    return () => {
      map.off('zoomend', update);
    };
  }, [map]);
  return close;
}

/** „Soare și umbră” in the layers panel (#713): the switch, the date and the hour. */
export function SunShadowGroup({ shadow }: { shadow: SunShadowState }) {
  const t = useTranslations('map-terrain');
  const locale = useLocale();
  const close = useCloseEnough();
  if (!shadow.available) return null;

  const formatTime = (ms: number) =>
    new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: TIME_ZONE,
    }).format(new Date(ms));
  const day = shadow.day;
  const length = day ? Math.floor((day.sunset - day.sunrise) / 60_000) : 0;

  return (
    <section
      aria-label={t('shadow.title')}
      className="mt-4 flex flex-col gap-3 border-t border-border pt-4"
    >
      <div className="flex items-center gap-3">
        <LayerThumb id="shadow" active={shadow.enabled} />
        <Switch
          label={t('shadow.title')}
          checked={shadow.enabled}
          onCheckedChange={shadow.setEnabled}
          className="flex-1"
        />
      </div>
      {shadow.enabled ? (
        <>
          <Input
            label={t('shadow.date')}
            type="date"
            value={shadow.date}
            onChange={(event) => {
              if (event.target.value) shadow.setDate(event.target.value);
            }}
          />
          {day ? (
            <>
              <Slider
                label={t('shadow.hour')}
                min={0}
                max={length}
                step={STEP_MINUTES}
                value={[Math.min(shadow.minute, length)]}
                onValueChange={([value]) => shadow.setMinute(value ?? 0)}
                formatValue={(value) => formatTime(day.sunrise + value * 60_000)}
              />
              <p className="flex justify-between text-xs text-text-muted">
                <span>{t('daylight.sunrise', { time: formatTime(day.sunrise) })}</span>
                <span>{t('daylight.sunset', { time: formatTime(day.sunset) })}</span>
              </p>
            </>
          ) : null}
          {shadow.failed ? (
            <p role="alert" className="text-sm text-text">
              {t('shadow.failed')}
            </p>
          ) : null}
          {!close ? <p className="text-sm text-text">{t('shadow.zoomIn')}</p> : null}
          <p className="text-xs text-text-muted">{t('shadow.note')}</p>
        </>
      ) : null}
    </section>
  );
}

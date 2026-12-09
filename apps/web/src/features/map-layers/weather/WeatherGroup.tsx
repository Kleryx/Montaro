'use client';

import type { WeatherLayerName } from '@montaro/map-style';
import { Button, Slider } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo } from 'react';

import type { WeatherLayerConfig } from './config';
import type { WeatherState } from './useWeather';

const TIME_ZONE = 'Europe/Bucharest';

function hexToRgba(hex: string, opacity: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${opacity})`;
}

/** The colour scale of a layer: its stops evenly spaced, with the value of each stop under it. */
function WeatherLegend({
  name,
  layer,
  locale,
}: {
  name: WeatherLayerName;
  layer: WeatherLayerConfig;
  locale: string;
}) {
  const t = useTranslations('map-layers');
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const stops = layer.legend;
  const last = Math.max(stops.length - 1, 1);
  const gradient = stops
    .map((stop, index) => `${hexToRgba(stop.color, stop.opacity)} ${(index / last) * 100}%`)
    .join(', ');
  const unit =
    layer.period_hours != null
      ? t('weather.unitPeriod', { unit: layer.unit, hours: layer.period_hours })
      : layer.unit;
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-sm font-medium text-text">
        {t('weather.legend', { layer: t(`weather.layers.${name}`), unit })}
      </figcaption>
      <div
        aria-hidden="true"
        className="h-3 rounded-sm border border-border-strong"
        style={{
          backgroundImage: `linear-gradient(to right, ${gradient}), repeating-conic-gradient(#d0d4d8 0 25%, #ffffff 0 50%)`,
          backgroundSize: '100% 100%, 8px 8px',
        }}
      />
      <ol className="relative h-4 text-xs text-text-muted tabular-nums">
        {stops.map((stop, index) => {
          const left = (index / last) * 100;
          const shift = index === 0 ? '0' : index === stops.length - 1 ? '-100%' : '-50%';
          return (
            <li
              key={stop.value}
              className="absolute top-0 whitespace-nowrap"
              style={{ left: `${left}%`, transform: `translateX(${shift})` }}
            >
              {number.format(stop.value)}
            </li>
          );
        })}
      </ol>
      <p className="sr-only">
        {t('weather.legendRange', {
          min: number.format(stops[0]!.value),
          max: number.format(stops[stops.length - 1]!.value),
          unit,
        })}
      </p>
    </figure>
  );
}

/**
 * The „Vreme” group of the layers panel: one ECMWF layer at a time (or none), the forecast hour,
 * the run, the colour scale and the precision note. Without a forecast it says so plainly.
 */
export function WeatherGroup({ weather }: { weather: WeatherState }) {
  const t = useTranslations('map-layers');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const titleId = useId();
  const radioName = useId();

  const formatTime = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: TIME_ZONE,
      }),
    [locale],
  );
  const format = (iso: string) => formatTime.format(new Date(iso));

  const { data, layer, hours, hour } = weather;
  const hourIndex = hour ? hours.indexOf(hour) : 0;
  const layerConfig = data && layer ? data.layers[layer] : undefined;

  return (
    <section aria-labelledby={titleId} className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
      <h3 id={titleId} className="text-sm font-semibold text-text">
        {t('weather.title')}
      </h3>

      {weather.config === 'pending' ? (
        <p className="text-sm text-text-muted">{t('weather.loading')}</p>
      ) : null}

      {weather.config === 'unavailable' ? (
        <p role="status" className="text-sm text-text">
          {t('weather.unavailable')}
        </p>
      ) : null}

      {weather.config === 'ready' && data ? (
        <>
          <fieldset className="flex flex-col">
            <legend className="sr-only">{t('weather.choose')}</legend>
            {[null, ...weather.available].map((name) => (
              <label
                key={name ?? 'none'}
                className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text"
              >
                <input
                  type="radio"
                  name={radioName}
                  className="size-4 accent-brand"
                  checked={layer === name}
                  onChange={() => weather.setLayer(name)}
                />
                {name ? t(`weather.layers.${name}`) : t('weather.none')}
              </label>
            ))}
          </fieldset>

          {layer && hour && layerConfig ? (
            <div className="flex flex-col gap-3">
              {weather.canPlay ? (
                <Button
                  variant="secondary"
                  className="self-start"
                  aria-pressed={weather.playing}
                  onClick={() => weather.setPlaying(!weather.playing)}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                    fill="currentColor"
                  >
                    {weather.playing ? (
                      <path d="M4 3h3v10H4zM9 3h3v10H9z" />
                    ) : (
                      <path d="M4 2.5v11l9-5.5z" />
                    )}
                  </svg>
                  {weather.playing ? t('weather.pause') : t('weather.play')}
                </Button>
              ) : null}
              {hours.length > 1 ? (
                <Slider
                  label={t('weather.hour')}
                  min={0}
                  max={hours.length - 1}
                  step={1}
                  value={[hourIndex]}
                  onValueChange={([index]) => {
                    const next = hours[index ?? 0];
                    if (next) weather.setHour(next.valid_time);
                  }}
                  formatValue={(index) => format(hours[index]?.valid_time ?? hour.valid_time)}
                />
              ) : (
                <p className="text-sm text-text">
                  {t('weather.hour')}: <span className="tabular-nums">{format(hour.valid_time)}</span>
                </p>
              )}
              <WeatherLegend name={layer} layer={layerConfig} locale={locale} />
              {/* While playing, each hour loads in the background: no message on every frame. */}
              {weather.status === 'loading' && !weather.playing ? (
                <p role="status" className="text-sm text-text-muted">
                  {t('weather.layerLoading')}
                </p>
              ) : null}
              {weather.status === 'error' ? (
                <p role="alert" className="text-sm text-critical-text">
                  {t('weather.layerError')}
                </p>
              ) : null}
            </div>
          ) : null}

          <p className="text-xs text-text-muted">{t('weather.run', { run: format(data.run) })}</p>
          <p className="text-xs text-text-muted">
            {data.gridKm != null
              ? t('weather.precision', { km: Math.round(data.gridKm) })
              : t('weather.precisionNoGrid')}
          </p>
        </>
      ) : null}
    </section>
  );
}

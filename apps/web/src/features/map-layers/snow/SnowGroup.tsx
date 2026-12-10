'use client';

import { Switch } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';

import type { SnowIndex } from './config';
import type { SnowState } from './useSnow';

const DAY_MS = 86_400_000;
/** From this age on, the panel warns that the snow may have changed since the image. */
const OLD_AFTER_DAYS = 4;

function hexToRgba(hex: string, opacity: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${opacity})`;
}

/** The snow scale, „no snow” and „not known” (hatched, so it does not depend on colour alone). */
function SnowLegend({ index }: { index: SnowIndex }) {
  const t = useTranslations('map-layers');
  const { stops, unknown_color: unknown } = index.legend;
  const first = stops[0]!;
  const last = stops[stops.length - 1]!;
  const gradient = stops
    .map(
      (stop) =>
        `${hexToRgba(stop.color, stop.opacity)} ${((stop.value - first.value) / (last.value - first.value)) * 100}%`,
    )
    .join(', ');
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium text-text">{t('snow.legendTitle')}</figcaption>
      <div
        aria-hidden="true"
        className="h-3 rounded-sm border border-border-strong"
        style={{
          backgroundImage: `linear-gradient(to right, ${gradient}), repeating-conic-gradient(#d0d4d8 0 25%, #ffffff 0 50%)`,
          backgroundSize: '100% 100%, 8px 8px',
        }}
      />
      <div className="flex justify-between text-xs text-text-muted tabular-nums">
        <span>{first.value}%</span>
        <span>{last.value}%</span>
      </div>
      <p className="sr-only">{t('snow.legendRange', { min: first.value, max: last.value })}</p>
      <ul className="flex flex-col gap-1">
        <li className="flex min-h-8 items-center gap-2 text-sm text-text">
          <span
            aria-hidden="true"
            className="inline-block size-4 shrink-0 rounded-sm border border-border-strong"
            style={{
              backgroundImage: 'repeating-conic-gradient(#d0d4d8 0 25%, #ffffff 0 50%)',
              backgroundSize: '8px 8px',
            }}
          />
          <span>{t('snow.none', { min: index.snow_min_percent })}</span>
        </li>
        <li className="flex min-h-8 items-center gap-2 text-sm text-text">
          <span
            aria-hidden="true"
            className="inline-block size-4 shrink-0 rounded-sm border border-border-strong"
            style={{
              backgroundImage: `repeating-linear-gradient(135deg, ${hexToRgba(unknown, 0.8)} 0 2px, ${hexToRgba(unknown, 0.25)} 2px 6px)`,
            }}
          />
          <span>{t('snow.unknown')}</span>
        </li>
      </ul>
    </figure>
  );
}

/**
 * The „Zăpadă” group of the layers panel (#714): the switch, the date of the satellite image, the
 * legend (snow percent, no snow, not known under clouds) and what the layer is. Without an image it
 * says so plainly.
 */
export function SnowGroup({ snow }: { snow: SnowState }) {
  const t = useTranslations('map-layers');
  const locale = useLocale() === 'en' ? 'en-GB' : 'ro-RO';
  const titleId = useId();
  const { source } = snow;

  let date: string | null = null;
  let ageDays = 0;
  if (source) {
    const when = new Date(`${source.index.image_date}T12:00:00Z`);
    date = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(when);
    ageDays = Math.max(0, Math.floor((Date.now() - when.getTime()) / DAY_MS));
  }

  return (
    <section
      aria-labelledby={titleId}
      className="mt-4 flex flex-col gap-3 border-t border-border pt-4"
    >
      <h3 id={titleId} className="text-sm font-semibold text-text">
        {t('snow.title')}
      </h3>

      {snow.config === 'pending' ? (
        <p className="text-sm text-text-muted">{t('snow.loading')}</p>
      ) : null}

      {snow.config === 'unavailable' ? (
        <p role="status" className="text-sm text-text">
          {t('snow.unavailable')}
        </p>
      ) : null}

      {snow.config === 'ready' && source && date ? (
        <>
          <Switch
            label={t('snow.switch')}
            checked={snow.enabled}
            onCheckedChange={snow.setEnabled}
          />
          <p className="text-sm text-text">{t('snow.date', { date })}</p>
          {ageDays >= OLD_AFTER_DAYS ? (
            <p role="status" className="text-sm text-text">
              {t('snow.old', { days: ageDays })}
            </p>
          ) : null}
          {snow.enabled ? (
            <>
              <SnowLegend index={source.index} />
              {snow.status === 'loading' ? (
                <p role="status" className="text-sm text-text-muted">
                  {t('snow.layerLoading')}
                </p>
              ) : null}
              {snow.status === 'error' ? (
                <p role="alert" className="text-sm text-critical-text">
                  {t('snow.layerError')}
                </p>
              ) : null}
            </>
          ) : null}
          <p className="text-xs text-text-muted">{t('snow.note')}</p>
          <p className="text-xs text-text-muted">
            {t('snow.attribution', { text: source.index.attribution })}
          </p>
        </>
      ) : null}
    </section>
  );
}

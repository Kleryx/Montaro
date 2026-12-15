'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { Button, MarkingBadge, SwapIcon } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { DifficultTrailGuideLink } from '@/features/guide-applications/GuideLinks';
import { VerificationBadge } from '@/features/trail-verification/VerificationBadge';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';
import { formatLength, splitDuration } from './format';
import { TrailStatTiles } from './TrailStatTiles';

const SAC_SCALES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as const;
type SacScale = (typeof SAC_SCALES)[number];

type StatKey =
  'length' | 'ascent' | 'descent' | 'duration' | 'effort' | 'sac' | 'minEle' | 'maxEle';

function isSac(value: string | null): value is SacScale {
  return value !== null && (SAC_SCALES as readonly string[]).includes(value);
}

/** Splits "A - B - C" from the OpenStreetMap name: start, the places in between and destination. */
function routeParts(trail: TrailDetail): { from: string | null; via: string | null; to: string } {
  const parts = trail.name
    .split(/\s+[-–—]\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const named = parts.length >= 2;
  return {
    from: trail.from_name ?? (named ? (parts[0] ?? null) : null),
    via: parts.length >= 3 ? parts.slice(1, -1).join(', ') : null,
    to: trail.to_name ?? (named ? (parts[parts.length - 1] ?? trail.name) : trail.name),
  };
}

/**
 * The header as a closed signpost (T3, #604): a spruce plate with an arrow tip, the marking on
 * white, the destination and the distance at the tip. Under it: where it starts, the marking and
 * the areas.
 */
export function TrailHeader({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  const locale = useLocale() as MarkingLocale;
  const zones = trail.areas.map((area) => area.name).filter((name): name is string => !!name);
  const { from, via, to } = routeParts(trail);
  const label = markingLabel(trail.marking, locale);
  const length =
    trail.length_m === null
      ? t('unknown')
      : formatLength(trail.length_m, (value, options) => format.number(value, options));
  const origin = from
    ? via
      ? t('header.fromVia', { from, via })
      : t('header.from', { from })
    : via
      ? t('header.via', { via })
      : null;

  return (
    <header className="relative z-10 -mt-14 flex flex-col gap-2 md:mt-0">
      <div className="mr-2 [filter:drop-shadow(0_2px_6px_rgba(23,37,30,0.25))]">
        <div className="flex min-h-20 items-center gap-3 rounded-l-control bg-brand py-3 pr-10 pl-3 text-on-brand [clip-path:polygon(0_0,calc(100%-26px)_0,100%_50%,calc(100%-26px)_100%,0_100%)]">
          <MarkingBadge marking={trail.marking} label={label} size="lg" showLabel={false} />
          <h1 className="line-clamp-3 min-w-0 flex-1 text-[30px] leading-[1.05] font-bold">
            <span className="sr-only">{trail.name}</span>
            <span aria-hidden="true">{to}</span>
          </h1>
          <span className="shrink-0 text-xl font-bold whitespace-nowrap tabular-nums">
            {length}
          </span>
        </div>
      </div>
      {origin ? <p className="text-text-muted">{origin}</p> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MarkingBadge marking={trail.marking} label={label} size="sm" />
        {trail.ref ? <span className="text-sm text-text-muted">{trail.ref}</span> : null}
        <VerificationBadge trail={trail} />
      </div>
      <p className="text-sm text-text-muted">
        <span className="font-medium">{t('header.zones')}: </span>
        {zones.length > 0 ? zones.join(', ') : t('unknown')}
      </p>
    </header>
  );
}

export function TrailStats({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const format = useFormatter();
  const { direction, setDirection } = useTrailPage();
  const reversed = direction === 'reverse';
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);

  const ascent = reversed ? trail.descent_m : trail.ascent_m;
  const descent = reversed ? trail.ascent_m : trail.descent_m;
  const durationSeconds = reversed ? trail.duration_reverse_s : trail.duration_s;
  const duration = durationSeconds === null ? null : splitDuration(durationSeconds);
  const sac = isSac(trail.sac_scale_max) ? trail.sac_scale_max : null;

  const items: { key: StatKey; value: string | null }[] = [
    {
      key: 'length',
      value: trail.length_m === null ? null : formatLength(trail.length_m, number),
    },
    { key: 'ascent', value: ascent === null ? null : `${number(Math.round(ascent))} m` },
    { key: 'descent', value: descent === null ? null : `${number(Math.round(descent))} m` },
    { key: 'duration', value: duration === null ? null : t('stats.durationValue', duration) },
    {
      key: 'effort',
      value: trail.effort === null ? null : t('stats.effortValue', { value: trail.effort }),
    },
    { key: 'sac', value: sac === null ? null : `${sac} · ${t(`sac.${sac}.name`)}` },
    {
      key: 'minEle',
      value: trail.min_ele_m === null ? null : `${number(Math.round(trail.min_ele_m))} m`,
    },
    {
      key: 'maxEle',
      value: trail.max_ele_m === null ? null : `${number(Math.round(trail.max_ele_m))} m`,
    },
  ];
  const known = items.filter((item) => item.value !== null);
  const missing = items.filter((item) => item.value === null);
  const missingText = format.list(missing.map((item) => t(`stats.fields.${item.key}`)));

  return (
    <section aria-labelledby="trail-stats-title" className="flex flex-col gap-3">
      <h2 id="trail-stats-title" className="sr-only">
        {t('stats.title')}
      </h2>
      {known.length > 0 ? (
        <TrailStatTiles
          values={{
            length: items[0]!.value,
            ascent: items[1]!.value,
            descent: items[2]!.value,
            duration: items[3]!.value,
            effort: trail.effort,
            sac:
              sac === null
                ? null
                : { scale: SAC_SCALES.indexOf(sac) + 1, text: `${sac} · ${t(`sac.${sac}.name`)}` },
            minEle: items[6]!.value,
            maxEle: items[7]!.value,
            minEleM: trail.min_ele_m,
            maxEleM: trail.max_ele_m,
          }}
        />
      ) : null}
      {missing.length > 0 ? (
        <p className="text-sm">
          {t('stats.unknownGroup', {
            fields: missingText.charAt(0).toLocaleUpperCase() + missingText.slice(1),
          })}
        </p>
      ) : null}
      {sac ? <p className="text-sm text-text-muted">{t(`sac.${sac}.help`)}</p> : null}
      {sac && SAC_SCALES.indexOf(sac) >= 2 ? <DifficultTrailGuideLink /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          aria-pressed={reversed}
          onClick={() => setDirection(reversed ? 'forward' : 'reverse')}
        >
          <SwapIcon />
          {t('direction.reverse')}
        </Button>
        <span role="status" className="text-sm text-text-muted">
          {reversed ? t('direction.isReversed') : t('direction.isForward')}
        </span>
      </div>
    </section>
  );
}

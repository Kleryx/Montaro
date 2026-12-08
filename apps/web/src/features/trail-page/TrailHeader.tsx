'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { Button, MarkingBadge, StatTile } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { VerificationBadge } from '@/features/trail-verification/VerificationBadge';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';
import { formatLength, splitDuration } from './format';

const SAC_SCALES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as const;
type SacScale = (typeof SAC_SCALES)[number];

function isSac(value: string | null): value is SacScale {
  return value !== null && (SAC_SCALES as readonly string[]).includes(value);
}

export function TrailHeader({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const locale = useLocale() as MarkingLocale;
  const zones = trail.areas.map((area) => area.name).filter((name): name is string => !!name);
  const route = [trail.from_name, trail.to_name].filter(Boolean).join(' → ');

  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-2xl font-bold md:text-3xl">{trail.name}</h1>
      {route ? <p className="text-text-muted">{route}</p> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MarkingBadge marking={trail.marking} label={markingLabel(trail.marking, locale)} />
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
  const unknown = t('unknown');
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);

  const ascent = reversed ? trail.descent_m : trail.ascent_m;
  const descent = reversed ? trail.ascent_m : trail.descent_m;
  const durationSeconds = reversed ? trail.duration_reverse_s : trail.duration_s;
  const duration = durationSeconds === null ? null : splitDuration(durationSeconds);
  const sac = isSac(trail.sac_scale_max) ? trail.sac_scale_max : null;

  return (
    <section aria-labelledby="trail-stats-title" className="flex flex-col gap-3">
      <h2 id="trail-stats-title" className="sr-only">
        {t('stats.title')}
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile
          label={t('stats.length')}
          value={trail.length_m === null ? null : formatLength(trail.length_m, number)}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.ascent')}
          value={ascent === null ? null : number(Math.round(ascent))}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.descent')}
          value={descent === null ? null : number(Math.round(descent))}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.duration')}
          value={duration === null ? null : t('stats.durationValue', duration)}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.effort')}
          value={trail.effort === null ? null : t('stats.effortValue', { value: trail.effort })}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.sac')}
          value={sac === null ? null : `${sac} · ${t(`sac.${sac}.name`)}`}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.minEle')}
          value={trail.min_ele_m === null ? null : number(Math.round(trail.min_ele_m))}
          unit="m"
          unknownLabel={unknown}
        />
        <StatTile
          label={t('stats.maxEle')}
          value={trail.max_ele_m === null ? null : number(Math.round(trail.max_ele_m))}
          unit="m"
          unknownLabel={unknown}
        />
      </div>
      <p className="text-sm text-text-muted">{t('stats.durationNote')}</p>
      {sac ? <p className="text-sm text-text-muted">{t(`sac.${sac}.help`)}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          aria-pressed={reversed}
          onClick={() => setDirection(reversed ? 'forward' : 'reverse')}
        >
          {t('direction.reverse')}
        </Button>
        <span role="status" className="text-sm text-text-muted">
          {reversed ? t('direction.isReversed') : t('direction.isForward')}
        </span>
      </div>
    </section>
  );
}

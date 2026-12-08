'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';
import { formatLength } from '@/features/trail-page/format';

import { accessibilityKey, fetchAccessibility } from './api';

type Translate = ReturnType<typeof useTranslations<'trail-accessibility'>>;

/** The OSM value in words; a value without a translation is shown as OpenStreetMap has it. */
function valueLabel(t: Translate, group: 'surface' | 'smoothness', value: string): string {
  const key = `${group}.${value}` as Parameters<Translate>[0];
  return value === 'unknown' ? t('unknown') : t.has(key) ? t(key) : value;
}

/**
 * What OpenStreetMap says about the surface, smoothness, slope and steps of the trail, for people
 * with reduced mobility. A criterion without data says "unknown"; nothing is guessed.
 */
export function AccessibilitySection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-accessibility');
  const format = useFormatter();
  const query = useQuery({
    queryKey: accessibilityKey(trail.slug),
    queryFn: ({ signal }) => fetchAccessibility(trail.slug, signal),
    retry: false,
  });
  const data = query.data;
  const length = (meters: number) => formatLength(meters, (v, o) => format.number(v, o));
  const lengths = (
    group: 'surface' | 'smoothness',
    items: { value: string; length_m: number }[],
  ) =>
    items.length === 0 ? (
      t('unknown')
    ) : (
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.value}>
            {valueLabel(t, group, item.value)}: {length(item.length_m)}
          </li>
        ))}
      </ul>
    );

  let body;
  if (data) {
    body = (
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-text-muted">{t('wheelchair.label')}</dt>
        <dd>{t(`wheelchair.${data.wheelchair}`)}</dd>
        <dt className="text-text-muted">{t('surface.label')}</dt>
        <dd>{lengths('surface', data.surfaces)}</dd>
        <dt className="text-text-muted">{t('smoothness.label')}</dt>
        <dd>{lengths('smoothness', data.smoothness)}</dd>
        <dt className="text-text-muted">{t('incline.label')}</dt>
        <dd>
          {data.max_incline_pct === null
            ? t('unknown')
            : `${format.number(data.max_incline_pct, { maximumFractionDigits: 1 })}%`}
        </dd>
        <dt className="text-text-muted">{t('steps.label')}</dt>
        <dd>
          {data.has_steps === null ? t('unknown') : data.has_steps ? t('steps.yes') : t('steps.no')}
        </dd>
      </dl>
    );
  } else if (query.isError) {
    body = <p>{t('error')}</p>;
  } else {
    body = (
      <p role="status" className="text-text-muted">
        {t('loading')}
      </p>
    );
  }

  return (
    <section aria-labelledby="trail-accessibility-title" className="flex flex-col gap-3">
      <h2 id="trail-accessibility-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      {body}
      <p className="text-sm text-text-muted">{t('disclaimer')}</p>
    </section>
  );
}

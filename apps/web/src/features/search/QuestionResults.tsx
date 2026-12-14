'use client';

import { Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { AiTrailList } from '@/features/ai-search/AiTrailCard';

import { fetchQuestion, type QuestionResults as Results } from './api';

type Chip = Results['chips'][number];

/**
 * Exact results for a question in words (#1023): the area and the conditions written in it are
 * filters, without AI. What was understood is shown as chips, so the person sees why these trails.
 * When no trail meets everything, close results are shown apart, with what makes them close.
 * A question with no known area and no condition gets `fallback`, the plain name search.
 */
export function QuestionResults({ q, fallback }: { q: string; fallback: ReactNode }) {
  const t = useTranslations('search');
  const ta = useTranslations('ai-search');
  const locale = useLocale();
  const format = useFormatter();
  const question = useQuery({
    queryKey: ['search', 'question', q, locale],
    queryFn: ({ signal }) => fetchQuestion(q, locale, signal),
  });

  if (question.isError) {
    return (
      <div role="alert" className="space-y-2">
        <p>{t('error')}</p>
        <button type="button" className="min-h-11 underline" onClick={() => void question.refetch()}>
          {t('retry')}
        </button>
      </div>
    );
  }
  if (question.isPending) {
    return (
      <p role="status" className="text-text-muted">
        <span className="mt-shimmer">{t('loading')}</span>
      </p>
    );
  }
  const data = question.data;
  if (!data.understood) return <>{fallback}</>;

  const number = (value: unknown, factor: number) =>
    format.number(Number(value) / factor, { maximumFractionDigits: 1 });
  function label({ field, value }: Chip): string {
    switch (field) {
      case 'length_min':
      case 'length_max':
        return ta(`chip.${field}`, { value: number(value, 1000) });
      case 'duration_max':
        return ta('chip.duration_max', { value: number(value, 3600) });
      case 'effort':
        return ta('chip.effort', {
          value: (value as number[])
            .map((level) => ta(`values.effort.${level}` as 'values.effort.1'))
            .join(', '),
        });
      case 'loop':
        return value === true ? ta('chip.loop') : ta('chip.notLoop');
      case 'has_hut':
        return ta('chip.has_hut');
      case 'has_water':
        return ta('chip.has_water');
      default:
        return ta(`chip.${field}` as 'chip.area_name', { value: String(value) });
    }
  }
  const area = typeof data.filters.area_name === 'string' ? data.filters.area_name : null;
  const missingArea = data.unsupported[0] ?? null;

  return (
    <div className="space-y-5">
      <section aria-labelledby="question-understood" className="space-y-2">
        <h2 id="question-understood" className="text-sm font-semibold">
          {ta('understoodTitle')}
        </h2>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {data.chips.map((chip) => (
            <li
              key={chip.field}
              className="rounded-full border border-border-strong bg-surface px-3 py-1 text-sm"
            >
              {label(chip)}
            </li>
          ))}
        </ul>
      </section>

      {missingArea ? (
        <div role="status">
          <Callout variant="warning" title={t('question.areaNotFound', { name: missingArea })} />
        </div>
      ) : null}

      {data.items.length > 0 ? (
        <section aria-labelledby="question-exact" className="space-y-3">
          <h2 id="question-exact" className="font-semibold">
            {ta('results.count', { count: data.items.length })}
          </h2>
          <AiTrailList items={data.items} label={ta('results.list')} />
        </section>
      ) : missingArea ? null : (
        <p role="status" className="font-medium">
          {t('question.noneExact')}
        </p>
      )}

      {data.nearby.length > 0 ? (
        <section aria-labelledby="question-nearby" className="space-y-3">
          <h2 id="question-nearby" className="font-semibold">
            {data.nearby_kind === 'same_area' && area
              ? t('question.nearSameArea', { area })
              : t('question.nearAnyArea')}
          </h2>
          <AiTrailList items={data.nearby} label={t('question.nearbyList')} />
        </section>
      ) : null}
    </div>
  );
}

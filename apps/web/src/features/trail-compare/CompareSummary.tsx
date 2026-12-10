'use client';

import { Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import { formatLength, splitDuration } from '@/features/trail-page/format';

import { type CompareColumn, columnName } from './columns';
import { type MetricKey, metricValue } from './metrics';

const LINES: { metric: MetricKey; key: 'shorter' | 'lessAscent' | 'faster' | 'higher' }[] = [
  { metric: 'length', key: 'shorter' },
  { metric: 'ascent', key: 'lessAscent' },
  { metric: 'duration', key: 'faster' },
  { metric: 'maxEle', key: 'higher' },
];

/**
 * Describes the differences ("shorter", "less ascent"). It never ranks the trails and never calls
 * one of them safe or better; a tie or a missing value produces no line.
 */
export function CompareSummary({ columns }: { columns: CompareColumn[] }) {
  const t = useTranslations('trail-compare');
  const format = useFormatter();
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);

  const text = (key: MetricKey, value: number): string => {
    if (key === 'length') return formatLength(value, number);
    if (key === 'duration') return t('duration', splitDuration(value));
    return t('meters', { value: number(Math.round(value)) });
  };

  const ready = columns.filter((column) => column.state.kind === 'ok');
  const sentences: string[] = [];
  for (const { metric, key } of LINES) {
    const known = ready.flatMap((column) => {
      const value = column.state.kind === 'ok' ? metricValue(column.state.trail, metric) : null;
      return value === null ? [] : [{ column, value }];
    });
    if (known.length < 2) continue;
    // "Shorter", "less ascent" and "faster" pick the smallest value; "higher" the largest.
    const sorted = [...known].sort((a, b) => (key === 'higher' ? b.value - a.value : a.value - b.value));
    const [first, second] = sorted;
    if (!first || !second || Math.round(first.value) === Math.round(second.value)) continue;
    const others = sorted.slice(1).map((item) => text(metric, item.value)).join(' / ');
    sentences.push(
      t(`summary.${key}`, {
        name: columnName(first.column),
        value: text(metric, first.value),
        others,
      }),
    );
  }

  return (
    <section aria-labelledby="compare-summary-title" className="flex flex-col gap-3">
      <h2 id="compare-summary-title" className="text-xl font-semibold">
        {t('summary.title')}
      </h2>
      {sentences.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5">
          {sentences.map((sentence) => (
            <li key={sentence}>{sentence}</li>
          ))}
        </ul>
      ) : (
        <p className="text-text-muted">{t('summary.none')}</p>
      )}
      <Callout variant="info">{t('summary.disclaimer')}</Callout>
    </section>
  );
}

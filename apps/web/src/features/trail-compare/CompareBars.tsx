'use client';

import { UnknownValue } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import { formatLength, splitDuration } from '@/features/trail-page/format';

import { type CompareColumn, columnName } from './columns';
import { METRICS, type MetricKey, metricValue } from './metrics';
import { seriesAt } from './palette';

/** One bar per trail for length, ascent, duration and highest point, all on a 0-to-maximum scale. */
export function CompareBars({ columns }: { columns: CompareColumn[] }) {
  const t = useTranslations('trail-compare');
  const format = useFormatter();
  const number = (value: number, options?: Intl.NumberFormatOptions) =>
    format.number(value, options);

  const text = (key: MetricKey, value: number): string => {
    if (key === 'length') return formatLength(value, number);
    if (key === 'duration') return t('duration', splitDuration(value));
    return t('meters', { value: number(Math.round(value)) });
  };

  return (
    <section aria-labelledby="compare-bars-title" className="flex flex-col gap-3">
      <h2 id="compare-bars-title" className="text-xl font-semibold">
        {t('bars.title')}
      </h2>
      <p className="text-sm text-text-muted">{t('bars.note')}</p>
      <div className="flex flex-col gap-5">
        {METRICS.map((key) => {
          const values = columns.map((column) =>
            column.state.kind === 'ok' ? metricValue(column.state.trail, key) : null,
          );
          const max = Math.max(0, ...values.map((value) => value ?? 0));
          return (
            <div key={key} role="group" aria-labelledby={`compare-bar-${key}`}>
              <h3 id={`compare-bar-${key}`} className="mb-1 font-medium">
                {t(`rows.${key}`)}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {columns.map((column, index) => {
                  const series = seriesAt(index);
                  const value = values[index] ?? null;
                  const share = value !== null && max > 0 ? (value / max) * 100 : 0;
                  return (
                    <li key={column.slug} className="flex flex-col gap-0.5 text-sm">
                      <span className="flex justify-between gap-2">
                        <span className="min-w-0 truncate">{columnName(column)}</span>
                        <span className="shrink-0 font-medium">
                          {value === null ? (
                            column.state.kind === 'loading' ? (
                              t('loading')
                            ) : (
                              <UnknownValue label={t('unknown')} />
                            )
                          ) : (
                            text(key, value)
                          )}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className="block h-3 w-full overflow-hidden rounded-full bg-surface-muted"
                      >
                        {value !== null ? (
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.max(share, 1.5)}%`,
                              backgroundColor: series.color,
                              // The same dash idea as the lines: a hatched bar for the dashed trail.
                              backgroundImage:
                                series.key === 'dashed'
                                  ? 'repeating-linear-gradient(45deg, transparent 0 4px, rgba(255,255,255,.55) 4px 7px)'
                                  : series.key === 'dotted'
                                    ? 'radial-gradient(rgba(255,255,255,.65) 1.5px, transparent 1.6px)'
                                    : undefined,
                              backgroundSize: series.key === 'dotted' ? '6px 6px' : undefined,
                            }}
                          />
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

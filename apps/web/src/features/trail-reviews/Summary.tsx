'use client';

import { useFormatter, useTranslations } from 'next-intl';

import type { ReviewSummary } from './api';
import { Stars } from './Stars';

/** Average (always with the review count), stars and the distribution bars with numbers. */
export function Summary({ summary }: { summary: ReviewSummary }) {
  const t = useTranslations('trail-reviews.summary');
  const format = useFormatter();
  if (summary.count === 0 || summary.average === null) {
    return <p className="text-text-muted">{t('none')}</p>;
  }
  const max = Math.max(1, ...Object.values(summary.distribution));
  return (
    <div role="group" aria-label={t('label')} className="flex flex-col gap-3 sm:flex-row sm:gap-8">
      <div className="flex flex-col gap-1">
        <Stars value={summary.average} />
        <p className="text-lg font-semibold">
          {t('line', {
            average: format.number(summary.average, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
            count: summary.count,
          })}
        </p>
      </div>
      <ul aria-label={t('distributionLabel')} className="flex flex-1 flex-col gap-1">
        {[5, 4, 3, 2, 1].map((stars) => {
          const count = summary.distribution[String(stars)] ?? 0;
          return (
            <li
              key={stars}
              aria-label={t('distributionRow', { stars, count })}
              className="flex items-center gap-2 text-sm"
            >
              <span aria-hidden="true" className="w-4 text-right">
                {stars}
              </span>
              <span
                aria-hidden="true"
                className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted"
              >
                <span
                  className="block h-full rounded-full bg-brand"
                  style={{ width: `${(count / max) * 100}%` }}
                />
              </span>
              <span aria-hidden="true" className="w-8 tabular-nums">
                {count}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

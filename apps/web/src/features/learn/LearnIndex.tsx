'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { GUIDE_CATEGORIES, type GuideCategory } from './categories';
import type { Guide } from './content';

/** Lowercases and drops diacritics so "ursi" finds "urși". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const iconProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
  className: 'shrink-0',
};

/** Outline icon of each filter chip, same stroke style as the rest of the app. */
const CATEGORY_ICONS: Record<GuideCategory | 'all', ReactNode> = {
  all: (
    <svg {...iconProps}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  ),
  basics: (
    <svg {...iconProps}>
      <path d="M2 5.5C4.5 4 8 4 12 6c4-2 7.5-2 10-.5v13c-2.5-1.5-6-1.5-10 .5-4-2-7.5-2-10-.5z" />
      <path d="M12 6v13" />
    </svg>
  ),
  planning: (
    <svg {...iconProps}>
      <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z" />
      <path d="M9 4v13.5M15 6.5V20" />
    </svg>
  ),
  gear: (
    <svg {...iconProps}>
      <path d="M9 3h6a2 2 0 0 1 2 2v1H7V5a2 2 0 0 1 2-2z" />
      <rect x="5" y="6" width="14" height="15" rx="3" />
      <path d="M9 12h6M9 16h6" />
    </svg>
  ),
  safety: (
    <svg {...iconProps}>
      <path d="M12 3 4 6v6c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V6z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </svg>
  ),
  nature: (
    <svg {...iconProps}>
      <path d="M12 3 6 12h3l-4 6h14l-4-6h3z" />
      <path d="M12 18v3" />
    </svg>
  ),
};

export function LearnIndex({ guides }: { guides: Guide[] }) {
  const t = useTranslations('learn');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GuideCategory | null>(null);

  const index = useMemo(
    () =>
      guides.map((guide) => ({
        guide,
        text: normalize(`${guide.title} ${guide.description} ${guide.body}`),
      })),
    [guides],
  );
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const results = index
    .filter(
      ({ guide, text }) =>
        (category === null || guide.category === category) &&
        words.every((word) => text.includes(word)),
    )
    .map(({ guide }) => guide);

  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${
      active ? 'border-text bg-surface-muted font-semibold' : 'border-border hover:bg-surface-muted'
    }`;

  return (
    <section className="mx-auto max-w-page-wide py-6">
      <h1 className="text-3xl font-bold">{t('title')}</h1>
      <p className="mt-2 text-text-muted">{t('intro')}</p>
      <div className="mt-6">
        <label htmlFor="learn-search" className="block text-sm font-medium">
          {t('searchLabel')}
        </label>
        <input
          id="learn-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchPlaceholder')}
          className="mt-1 min-h-11 w-full rounded-lg border border-border bg-transparent px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </div>
      <div role="group" aria-label={t('categoriesLabel')} className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={category === null}
          className={chip(category === null)}
          onClick={() => setCategory(null)}
        >
          {CATEGORY_ICONS.all}
          {t('categoryAll')}
        </button>
        {GUIDE_CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={category === item}
            className={chip(category === item)}
            onClick={() => setCategory(item)}
          >
            {CATEGORY_ICONS[item]}
            {t(`categories.${item}`)}
          </button>
        ))}
      </div>
      <p role="status" className="mt-4 text-sm text-text-muted">
        {t('resultCount', { count: results.length })}
      </p>
      {results.length === 0 ? (
        <p className="mt-2">{t('noResults')}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {results.map((guide) => (
            <li key={guide.slug}>
              <Link
                href={`/learn/${guide.slug}`}
                className="block min-h-11 rounded-lg border border-border p-4 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span className="block text-lg font-semibold">{guide.title}</span>
                <span className="mt-1 block text-sm text-text-muted">{guide.description}</span>
                <span className="mt-2 flex flex-wrap gap-2 text-xs text-text-muted">
                  <span>{t(`categories.${guide.category}`)}</span>
                  {guide.reviewedBy ? null : <span>· {t('unreviewedBadge')}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

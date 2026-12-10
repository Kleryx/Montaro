'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { GUIDE_CATEGORIES, type GuideCategory } from './categories';
import type { Guide } from './content';

/** Lowercases and drops diacritics so "ursi" finds "urși". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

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
    `min-h-11 rounded-full border px-4 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${
      active ? 'border-text bg-surface-muted font-semibold' : 'border-border hover:bg-surface-muted'
    }`;

  return (
    <section className="mx-auto max-w-3xl py-6">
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

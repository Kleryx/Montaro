'use client';

import { Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

import { Link } from '@/i18n/navigation';

import { PAGE_LIMIT, SEARCH_TYPES, type SearchItem, type SearchType } from './api';
import { hitHref } from './hit';
import { Highlight } from './Highlight';
import { QuestionResults } from './QuestionResults';
import { looksLikeQuestion } from './question';
import { ResultRow, TypeIcon } from './ResultRow';
import './search.css';
import { useSearch } from './useSearch';

/** A relief-like gradient in greens and teals, the same for the same id; no photo is invented. */
function reliefOf(id: string): CSSProperties {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const hue = 120 + (hash % 70);
  return {
    backgroundImage: `repeating-radial-gradient(circle at ${20 + (hash % 60)}% 120%, transparent 0 9px, rgb(255 255 255 / 0.14) 9px 10px), linear-gradient(135deg, hsl(${hue} 38% 34%), hsl(${hue + 28} 42% 20%))`,
  };
}

function ResultCards({ items, query }: { items: SearchItem[]; query: string }) {
  return (
    <ul className="mt-stagger m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item, index) => (
        <li
          key={`${item.type}-${item.id}`}
          style={{ '--mt-i-delay': `${Math.min(index, 8) * 60}ms` } as CSSProperties}
        >
          <article className="mt-hit-card mt-ai-glass group relative flex h-full flex-col overflow-hidden rounded-2xl text-text">
            <div aria-hidden="true" className="h-14" style={reliefOf(item.id)} />
            <div className="flex-1 p-3">
              <Link
                href={hitHref(item)}
                className="block after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <ResultRow item={item} highlight={query} />
              </Link>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

/**
 * The exact results of `/search?q=`. A question in words ("traseu ușor în Bucegi, sub 10 km") is
 * read for its area and conditions, which filter the trails (#1023); a name gets the name search.
 */
export function ExactResults({ q }: { q: string }) {
  const t = useTranslations('search');
  const query = q.trim();

  if (query.length < 2) return <p className="text-text-muted">{t('hint', { min: 2 })}</p>;
  if (looksLikeQuestion(query)) {
    return <QuestionResults q={query} fallback={<NameResults q={query} />} />;
  }
  return <NameResults q={query} />;
}

/** Every result of the name search (up to 25), with a tab per type. */
function NameResults({ q }: { q: string }) {
  const t = useTranslations('search');
  const search = useSearch(q, SEARCH_TYPES, PAGE_LIMIT);
  const query = q.trim();

  if (search.isError) {
    return (
      <div role="alert" className="space-y-2">
        <p>{t('error')}</p>
        <button type="button" className="min-h-11 underline" onClick={() => void search.refetch()}>
          {t('retry')}
        </button>
      </div>
    );
  }
  if (search.isPending) {
    return (
      <p role="status" className="text-text-muted">
        <span className="mt-shimmer">{t('loading')}</span>
      </p>
    );
  }
  const items = search.data.items;
  if (items.length === 0) return <p className="text-text-muted">{t('noResults', { q: query })}</p>;

  const label = (type: SearchType | 'all') => (type === 'all' ? t('tabAll') : t(`groups.${type}`));
  const of = (type: SearchType | 'all') =>
    type === 'all' ? items : items.filter((item) => item.type === type);
  const tabs = (['all', ...SEARCH_TYPES] as const)
    .filter((type) => type === 'all' || of(type).length > 0)
    .map((type) => ({
      value: type,
      icon: (
        <TypeIcon type={type} size={16} className="me-1.5 inline-block shrink-0 align-[-3px]" />
      ),
      label: t('tabCount', { label: label(type), count: of(type).length }),
      content: <ResultCards items={of(type)} query={query} />,
    }));
  return <Tabs label={t('tabs')} items={tabs} />;
}

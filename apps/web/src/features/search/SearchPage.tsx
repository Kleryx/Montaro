'use client';

import { Callout, Tabs } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import { PAGE_LIMIT, SEARCH_TYPES, type SearchItem, type SearchType } from './api';
import { hitHref } from './hit';
import { ResultRow, TypeIcon } from './ResultRow';
import { SearchBox } from './SearchBox';
import { useSearch } from './useSearch';

function ResultList({ items }: { items: SearchItem[] }) {
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {items.map((item) => (
        <li key={`${item.type}-${item.id}`}>
          <Link href={hitHref(item)} className="block min-h-11 px-3 py-2 hover:bg-surface-muted">
            <ResultRow item={item} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** `/search?q=`: every result (up to 25), with a tab per type. */
export function SearchPage({ q }: { q: string }) {
  const t = useTranslations('search');
  const ta = useTranslations('ai-search');
  const notice = useSearchParams().get('notice');
  const search = useSearch(q, SEARCH_TYPES, PAGE_LIMIT);
  const query = q.trim();

  let body: React.ReactNode = null;
  if (search.isError) {
    body = (
      <div role="alert" className="space-y-2">
        <p>{t('error')}</p>
        <button type="button" className="min-h-11 underline" onClick={() => void search.refetch()}>
          {t('retry')}
        </button>
      </div>
    );
  } else if (search.isPending && query.length >= 2) {
    body = <p className="text-text-muted">{t('loading')}</p>;
  } else if (search.data) {
    const items = search.data.items;
    if (items.length === 0) {
      body = <p className="text-text-muted">{t('noResults', { q: query })}</p>;
    } else {
      const label = (type: SearchType | 'all') =>
        type === 'all' ? t('tabAll') : t(`groups.${type}`);
      const of = (type: SearchType | 'all') =>
        type === 'all' ? items : items.filter((item) => item.type === type);
      const tabs = (['all', ...SEARCH_TYPES] as const)
        .filter((type) => type === 'all' || of(type).length > 0)
        .map((type) => ({
          value: type,
          icon: (
            <TypeIcon
              type={type}
              size={16}
              className="me-1.5 inline-block shrink-0 align-[-3px]"
            />
          ),
          label: t('tabCount', { label: label(type), count: of(type).length }),
          content: <ResultList items={of(type)} />,
        }));
      body = <Tabs label={t('tabs')} items={tabs} />;
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      {notice === 'ai-unavailable' ? (
        <div role="status">
          <Callout variant="info" title={ta('fallbackNotice')} />
        </div>
      ) : null}
      <SearchBox />
      <p>
        <Link href="/search/ai" className="inline-flex min-h-11 items-center underline">
          {ta('describeLink')}
        </Link>
      </p>
      {query.length < 2 ? <p className="text-text-muted">{t('hint', { min: 2 })}</p> : null}
      {body}
    </main>
  );
}

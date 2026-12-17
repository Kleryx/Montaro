'use client';

import { Callout } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useState } from 'react';

import { SOURCE_TYPES, type SourceType, fetchNews, newsKey } from './api';
import { type NewsKey, newsText } from './messages';

function formatDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(iso));
}

export function NewsPage() {
  const locale = useLocale();
  const t = (key: NewsKey, values?: Record<string, string>) => newsText(locale, key, values);
  const [source, setSource] = useState<string | null>(null);
  const [type, setType] = useState<SourceType | null>(null);
  const query = useInfiniteQuery({
    queryKey: newsKey(source, type),
    queryFn: ({ pageParam, signal }) => fetchNews(source, type, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });

  const pages = query.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const allSources = pages[0]?.sources ?? [];
  const sources = type ? allSources.filter((s) => s.type === type) : allSources;
  const typeName = (value: string) => t(`type_${value}` as NewsKey);
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center rounded-full border px-4 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${
      active ? 'border-text bg-surface-muted font-semibold' : 'border-border hover:bg-surface-muted'
    }`;

  return (
    <section className="mx-auto max-w-page-narrow py-6">
      <h1 className="text-3xl font-bold">{t('title')}</h1>
      <p className="mt-2 text-text-muted">{t('intro')}</p>
      <div className="mt-4">
        <Callout variant="warning" title={t('disclaimer')} />
      </div>

      <div role="group" aria-label={t('typeLabel')} className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={type === null}
          className={chip(type === null)}
          onClick={() => {
            setType(null);
            setSource(null);
          }}
        >
          {t('allTypes')}
        </button>
        {SOURCE_TYPES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={type === value}
            className={chip(type === value)}
            onClick={() => {
              setType(value);
              setSource(null);
            }}
          >
            {typeName(value)}
          </button>
        ))}
      </div>

      {sources.length > 0 ? (
        <div role="group" aria-label={t('filterLabel')} className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={source === null}
            className={chip(source === null)}
            onClick={() => setSource(null)}
          >
            {t('allSources')}
          </button>
          {sources.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={source === item.id}
              className={chip(source === item.id)}
              onClick={() => setSource(item.id)}
            >
              {item.name}
            </button>
          ))}
        </div>
      ) : null}

      {query.isPending ? (
        <p role="status" className="mt-6 text-text-muted">
          {t('loading')}
        </p>
      ) : query.isError ? (
        <div className="mt-6" role="alert">
          <Callout variant="warning" title={t('error')} />
          <button
            type="button"
            className={`${chip(false)} mt-3`}
            onClick={() => void query.refetch()}
          >
            {t('retry')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <p role="status" className="mt-6 text-text-muted">
          {t('empty')}
        </p>
      ) : (
        <ul className="mt-6 flex flex-col gap-4">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg border border-border p-4">
              <h2 className="text-lg font-semibold">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {item.title}
                </a>
              </h2>
              <p className="mt-1 text-sm text-text-muted">
                <a
                  href={item.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {t('source', { name: item.source_name })}
                </a>
                {' · '}
                {t('typeTag', { type: typeName(item.source_type) })}
                {' · '}
                {item.published_at
                  ? t('date', { date: formatDate(item.published_at, locale) })
                  : t('dateUnknown')}
              </p>
              {item.summary ? <p className="mt-2 text-sm">{item.summary}</p> : null}
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="mt-2 inline-block text-sm font-medium underline"
              >
                {t('read')}
              </a>
            </li>
          ))}
        </ul>
      )}

      {query.hasNextPage ? (
        <button
          type="button"
          className={`${chip(false)} mt-6`}
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
        </button>
      ) : null}
    </section>
  );
}

'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { fetchPeaks, peaksKey, type ReachedPeak } from './api';
import { PeaksMap } from './PeaksMap';

const YEARS_BACK = 10;
const SELECT_CLASS =
  'min-h-11 rounded-md border border-border-strong bg-surface px-3 text-text focus-visible:outline-2 focus-visible:outline-offset-2';

function PeakRow({ item }: { item: ReachedPeak }) {
  const t = useTranslations('peaks');
  const format = useFormatter();
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });
  return (
    <li className="flex flex-col gap-0.5 rounded-md border border-border p-3">
      <span className="font-semibold">
        {item.poi.name}{' '}
        <span className="font-normal text-text-muted">
          ·{' '}
          {item.poi.ele_m === null
            ? t('eleUnknown')
            : t('ele', { ele: format.number(Math.round(item.poi.ele_m)) })}
        </span>
      </span>
      <span className="text-sm">
        {item.count === 1
          ? t('once', { date: date(item.first_reached_at) })
          : t('many', {
              count: item.count,
              first: date(item.first_reached_at),
              last: date(item.last_reached_at),
            })}
      </span>
    </li>
  );
}

/** The peaks the user reached in their own activities: a map and a list, highest first. */
export function Peaks() {
  const t = useTranslations('peaks');
  const router = useRouter();
  const yearId = useId();
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: YEARS_BACK }, (_, i) => thisYear - i);
  const [year, setYear] = useState<number | null>(null);

  const query = useQuery({
    queryKey: peaksKey(year),
    queryFn: ({ signal }) => fetchPeaks(year, signal),
  });
  const anonymous = query.error instanceof ApiError && query.error.status === 401;
  useEffect(() => {
    if (anonymous) router.replace('/login?next=/activities/peaks');
  }, [anonymous, router]);

  let body;
  if (anonymous) {
    body = <p>{t('redirecting')}</p>;
  } else if (query.isPending) {
    body = <Skeleton className="h-64" label={t('loading')} />;
  } else if (query.isError) {
    body = (
      <Callout variant="critical" title={t('loadFailed')}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  } else if (query.data.items.length === 0) {
    body = <p>{t('empty')}</p>;
  } else {
    const { items } = query.data;
    body = (
      <>
        <PeaksMap items={items} />
        <section aria-labelledby="peaks-list" className="flex flex-col gap-2">
          <h2 id="peaks-list" className="text-lg font-semibold">
            {t('list', { count: items.length })}
          </h2>
          <ol className="flex flex-col gap-2">
            {items.map((item) => (
              <PeakRow key={item.poi.id} item={item} />
            ))}
          </ol>
        </section>
      </>
    );
  }

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <Link href="/activities" className="underline">
          {t('back')}
        </Link>
      </div>
      <p className="text-sm text-text-muted">{t('intro')}</p>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={yearId}>{t('year')}</label>
        <select
          id={yearId}
          className={`${SELECT_CLASS} self-start`}
          value={year ?? ''}
          onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">{t('allYears')}</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      <div aria-live="polite" className="flex flex-col gap-4">
        {body}
      </div>
    </main>
  );
}

'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { formatDurationRange, formatLength } from '@/features/trail-page/format';

import { fetchPeakRoutes, peakRoutesKey, type SummitRoute } from './api';
import { SummitRouteDetails, useRouteTitle } from './SummitRouteDetails';

function Ascent({ route, open, onToggle }: { route: SummitRoute; open: boolean; onToggle: () => void }) {
  const t = useTranslations('summit-routes');
  const format = useFormatter();
  const title = useRouteTitle();
  const facts = [
    formatLength(route.length_m, format.number),
    route.ascent_m === null ? null : `+${format.number(route.ascent_m)} m`,
    route.duration_s === null ? null : formatDurationRange(route.duration_s),
    t('legs', { count: route.legs.length }),
  ].filter(Boolean);
  return (
    <li className="rounded-card border border-border bg-surface p-4 shadow-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title(route)}</span>
          <span className="block text-sm text-text-muted tabular-nums">{facts.join(' · ')}</span>
        </span>
        <span aria-hidden="true" className="text-text-muted">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open ? (
        <div className="mt-4 border-t border-border pt-4">
          <SummitRouteDetails route={route} />
        </div>
      ) : null}
    </li>
  );
}

/** "How to climb the peak": approved ascents made of marked trails. Hidden when there are none. */
export function PeakAscents({ peakId }: { peakId: string }) {
  const t = useTranslations('summit-routes');
  const searchParams = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(searchParams.get('ascent'));
  const routes = useQuery({
    queryKey: peakRoutesKey(peakId),
    queryFn: ({ signal }) => fetchPeakRoutes(peakId, signal),
  });
  const sectionRef = useRef<HTMLElement>(null);
  const loaded = routes.isSuccess && routes.data.items.length > 0;
  // Coming from the trails list: the section renders after its data, so the hash cannot scroll.
  useEffect(() => {
    if (loaded && searchParams.get('ascent')) sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [loaded, searchParams]);
  if (routes.isSuccess && routes.data.items.length === 0) return null;
  return (
    <section ref={sectionRef} id="peak-ascents" aria-labelledby="peak-ascents-title" className="flex scroll-mt-24 flex-col gap-3">
      <h2 id="peak-ascents-title" className="text-xl font-semibold">
        {t('section.title')}
      </h2>
      <p className="text-sm text-text-muted">{t('section.intro')}</p>
      {routes.isPending ? <Skeleton className="h-20" label={t('section.loading')} /> : null}
      {routes.isError ? (
        <Callout variant="critical" title={t('section.error')}>
          <Button variant="secondary" onClick={() => void routes.refetch()}>
            {t('section.retry')}
          </Button>
        </Callout>
      ) : null}
      {routes.isSuccess ? (
        <>
          <ul className="grid gap-2">
            {routes.data.items.map((route) => (
              <Ascent
                key={route.id}
                route={route}
                open={openId === route.id}
                onToggle={() => setOpenId(openId === route.id ? null : route.id)}
              />
            ))}
          </ul>
          <p className="text-sm text-text-muted">{t('section.disclaimer')}</p>
        </>
      ) : null}
    </section>
  );
}

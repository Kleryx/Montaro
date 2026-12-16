'use client';

import { Button, Callout, Dialog, EmptyState, Select, Skeleton, Tabs } from '@montaro/ui';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { errorKey, fetchTours, toursKey } from './api';
import { TourCard } from './TourCard';
import { TourDetail } from './TourDetail';
import { TourForm } from './TourForm';
import { TOUR_LEVELS, type TourLevel } from './schemas';

function TourList({
  scope,
  level,
  onOpen,
}: {
  scope: 'open' | 'mine';
  level: TourLevel | null;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations('community-partners');
  const query = useInfiniteQuery({
    queryKey: [...toursKey, 'list', scope, level],
    queryFn: ({ pageParam, signal }) => fetchTours({ scope, level }, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-32" label={t('loading')} />
        <Skeleton className="h-32" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col gap-2">
        <Callout variant="critical" title={t('list.failed')}>
          {t(`errors.${errorKey(query.error)}`)}
        </Callout>
        <Button variant="secondary" className="self-start" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        illustration="/illustrations/groups.svg"
        title={t(`empty.${scope}.title`)} description={t(`empty.${scope}.text`)}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {items.map((tour) => (
          <TourCard key={tour.id} tour={tour} onOpen={onOpen} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('more')}
        </Button>
      ) : null}
    </div>
  );
}

/** The "Tour partners" tab of `/community`: announce a tour, ask to join, accept, and keep a shared journal. */
export function ToursPanel({ initialTourId }: { initialTourId: string | null }) {
  const t = useTranslations('community-partners');
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initialTourId);
  const [level, setLevel] = useState<TourLevel | null>(null);

  return (
    <div className="flex flex-col gap-4 px-4 sm:px-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-text-muted">{t('intro')}</p>
        <Button onClick={() => setCreating(true)}>{t('create')}</Button>
      </div>
      <Select
        label={t('filter.level')}
        value={level ?? 'all'}
        onValueChange={(value) => setLevel(value === 'all' ? null : (value as TourLevel))}
        options={[
          { value: 'all', label: t('filter.all') },
          ...TOUR_LEVELS.map((value) => ({ value, label: t(`level.${value}`) })),
        ]}
      />
      <Tabs
        label={t('tabs.label')}
        items={(['open', 'mine'] as const).map((scope) => ({
          value: scope,
          label: t(`tabs.${scope}`),
          content: <TourList scope={scope} level={level} onOpen={setOpenId} />,
        }))}
      />
      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title={t('form.title')}
        closeLabel={t('close')}
        size="lg"
      >
        <TourForm
          onCreated={(tour) => {
            setCreating(false);
            setOpenId(tour.id);
            void client.invalidateQueries({ queryKey: toursKey });
          }}
        />
      </Dialog>
      <Dialog
        open={openId !== null}
        onOpenChange={(open) => {
          if (!open) setOpenId(null);
        }}
        title={t('detail.title')}
        closeLabel={t('close')}
        size="lg"
      >
        {openId ? (
          <TourDetail
            id={openId}
            onDeleted={() => {
              setOpenId(null);
              void client.invalidateQueries({ queryKey: toursKey });
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

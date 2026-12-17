'use client';

import { Dialog, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { errorKey, fetchTours, toursKey } from './api';
import { LEVEL_ICONS, TourCard } from './TourCard';
import { TourDetail } from './TourDetail';
import { TourForm } from './TourForm';
import { TOUR_LEVELS, type TourLevel } from './schemas';
import { MenuOptions } from '../CommunityShell';
import { Button, EmptyState, Icon, LoadError, Tile } from '../ui';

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
        <Skeleton className="h-48 rounded-[20px]" label={t('loading')} />
        <Skeleton className="h-48 rounded-[20px]" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <LoadError
        title={t('list.failed')}
        text={t(`errors.${errorKey(query.error)}`)}
        retry={t('retry')}
        onRetry={() => void query.refetch()}
      />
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
      <ul className="grid gap-4 xl:grid-cols-2">
        {items.map((tour) => (
          <TourCard key={tour.id} tour={tour} onOpen={onOpen} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          icon={<Icon name="down" className="size-[18px]" />}
          variant="secondary"
          className="self-center"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('more')}
        </Button>
      ) : null}
    </div>
  );
}

/** Which tours are shown. */
export interface ToursFilter {
  list: 'open' | 'mine';
  level: TourLevel | null;
}

/** The controls of the "Tour partners" feed, in the left menu of `/community`. */
export function ToursControls({
  value,
  onChange,
  onCreate,
}: {
  value: ToursFilter;
  onChange: (value: ToursFilter) => void;
  onCreate: () => void;
}) {
  const t = useTranslations('community-partners');
  return (
    <>
      <Button
        variant="secondary"
        icon={<Icon name="plus" />}
        className="w-full px-3"
        onClick={onCreate}
      >
        {t('create')}
      </Button>
      <MenuOptions
        label={t('tabs.label')}
        value={value.list}
        onChange={(list) => onChange({ ...value, list })}
        options={[
          { value: 'open', label: t('tabs.open'), icon: 'compass' },
          { value: 'mine', label: t('tabs.mine'), icon: 'user' },
        ]}
      />
      <MenuOptions<TourLevel | 'all'>
        label={t('filter.level')}
        value={value.level ?? 'all'}
        onChange={(level) => onChange({ ...value, level: level === 'all' ? null : level })}
        options={[
          { value: 'all', label: t('filter.all'), icon: 'route' },
          ...TOUR_LEVELS.map((level) => ({
            value: level,
            label: t(`level.${level}`),
            icon: LEVEL_ICONS[level],
          })),
        ]}
      />
    </>
  );
}

/** The "Tour partners" feed of `/community`: announce a tour, ask to join, accept, and keep a shared journal. */
export function ToursPanel({
  initialTourId,
  filter,
  creating,
  onCreatingChange,
}: {
  initialTourId: string | null;
  filter: ToursFilter;
  creating: boolean;
  onCreatingChange: (creating: boolean) => void;
}) {
  const t = useTranslations('community-partners');
  const client = useQueryClient();
  const [openId, setOpenId] = useState<string | null>(initialTourId);

  return (
    <div className="flex flex-col gap-4">
      <div className="community-card flex items-center gap-3 p-4">
        <Tile icon="backpack" tone="tour" />
        <p className="min-w-0 flex-1 text-sm text-text-muted">{t('intro')}</p>
      </div>
      <TourList scope={filter.list} level={filter.level} onOpen={setOpenId} />
      <Dialog
        open={creating}
        onOpenChange={onCreatingChange}
        title={t('form.title')}
        closeLabel={t('close')}
        size="lg"
      >
        <TourForm
          onCreated={(tour) => {
            onCreatingChange(false);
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

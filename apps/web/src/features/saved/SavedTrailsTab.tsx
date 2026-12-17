'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import {
  Badge,
  Button,
  Callout,
  Dialog,
  EmptyState,
  MarkingBadge,
  UnknownValue,
} from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { fetchSavedPage, savedListKey, type SavedItem } from '@/features/saved-trails/api';
import { useToggleSaved } from '@/features/saved-trails/hooks';
import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
import { AddToCollectionButton } from '@/features/collections/AddToCollectionButton';
import { Link } from '@/i18n/navigation';

/** The "Trails" tab: saved trails, newest first, with removal after a confirmation. */
export function SavedTrailsTab() {
  const t = useTranslations('saved');
  const [removing, setRemoving] = useState<SavedItem | null>(null);
  const toggle = useToggleSaved();
  const query = useInfiniteQuery({
    queryKey: savedListKey,
    queryFn: ({ pageParam, signal }) => fetchSavedPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });

  if (query.isPending) return <p role="status">{t('trails.loading')}</p>;
  if (query.isError) {
    return (
      <Callout variant="critical" title={t('trails.loadFailed')}>
        <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
          {t('trails.retry')}
        </Button>
      </Callout>
    );
  }

  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <EmptyState
        title={t('trails.empty')}
        illustration="/illustrations/saved.svg"
        action={
          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-2"
          >
            {t('trails.explore')}
          </Link>
        }
      />
    );
  }

  function confirmRemoval() {
    if (!removing) return;
    toggle.mutate({ trailId: removing.trail.id, saved: false });
    setRemoving(null);
  }

  return (
    <div className="flex flex-col gap-4">
      {toggle.isError ? (
        <p role="alert" className="font-medium text-critical-text">
          {t('trails.removeFailed')}
        </p>
      ) : null}
      <ul aria-label={t('trails.listLabel')} className="flex flex-col gap-3">
        {items.map((item) => (
          <SavedTrailCard key={item.trail.id} item={item} onRemove={() => setRemoving(item)} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="secondary"
          className="self-center"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('trails.loading') : t('trails.loadMore')}
        </Button>
      ) : null}
      {query.isFetchNextPageError ? (
        <p role="alert" className="font-medium text-critical-text">
          {t('trails.loadFailed')}
        </p>
      ) : null}
      <Dialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t('remove.title')}
        description={removing ? t('remove.body', { name: removing.trail.name }) : undefined}
        closeLabel={t('remove.close')}
      >
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setRemoving(null)}>
            {t('remove.cancel')}
          </Button>
          <Button type="button" variant="danger" onClick={confirmRemoval}>
            {t('remove.confirm')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

/** The cover photo of the trail, or its map when it has none: the same as in the other trail lists. */
function TrailPhoto({ trail }: { trail: SavedItem['trail'] }) {
  const cover = trail.cover ?? null;
  return (
    <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-muted sm:h-36 sm:w-48">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage
        <img
          src={cover.urls.thumb_400}
          alt={cover.alt_text ?? ''}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <TrailMapCover slug={trail.slug} name={trail.name} size="thumb" />
      )}
    </div>
  );
}

function SavedTrailCard({ item, onRemove }: { item: SavedItem; onRemove: () => void }) {
  const t = useTranslations('saved');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const { trail } = item;
  const retired = trail.status === 'retired';
  const unknown = <UnknownValue label={t('trails.unknown')} />;
  const marking = trail.marking ?? null;

  const length =
    trail.length_m === null
      ? unknown
      : t('trails.lengthKm', {
          value: format.number(trail.length_m / 1000, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
        });
  const ascent =
    trail.ascent_m === null
      ? unknown
      : t('trails.ascentM', { value: format.number(Math.round(trail.ascent_m)) });
  const savedAt = format.dateTime(new Date(item.saved_at), { dateStyle: 'medium' });

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-text">
      <article aria-labelledby={`saved-${trail.id}`} className="flex gap-3 sm:gap-4">
        <TrailPhoto trail={trail} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id={`saved-${trail.id}`} className="text-base font-semibold">
              <Link
                href={`/trails/${encodeURIComponent(trail.slug)}`}
                className="underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                {trail.name}
              </Link>
            </h3>
            {retired ? <Badge tone="warning">{t('trails.retired')}</Badge> : null}
          </div>
          <MarkingBadge
            size="sm"
            marking={marking}
            label={markingLabel(marking, locale)}
            className="min-w-0"
          />
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <div>
              <dt className="text-text-muted">{t('trails.length')}</dt>
              <dd className="font-medium">{length}</dd>
            </div>
            <div>
              <dt className="text-text-muted">{t('trails.ascent')}</dt>
              <dd className="font-medium">{ascent}</dd>
            </div>
          </dl>
          <p className="text-sm text-text-muted">{t('trails.savedOn', { date: savedAt })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              aria-label={t('trails.removeLabel', { name: trail.name })}
              onClick={onRemove}
            >
              {t('trails.remove')}
            </Button>
            <AddToCollectionButton trail={{ id: trail.id, name: trail.name }} />
          </div>
        </div>
      </article>
    </li>
  );
}

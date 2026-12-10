'use client';

import { Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import {
  confirmOverride,
  deleteOverride,
  overridesKey,
  listNeedsReview,
  reviewKey,
} from './client';
import { errorKey, ValueText } from './display';
import type { ReviewItem } from './schemas';

function ReviewRow({ item }: { item: ReviewItem }) {
  const t = useTranslations('admin-overrides');
  const queryClient = useQueryClient();
  const [done, setDone] = useState<'confirmed' | 'deleted' | null>(null);
  const slug = item.trail?.slug ?? null;
  const field = t(`fields.${item.field}`);
  const trailName = item.trail?.name ?? t('values.unknown');

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: reviewKey });
    if (slug) await queryClient.invalidateQueries({ queryKey: overridesKey(slug) });
  };
  const confirm = useMutation({
    mutationFn: () => confirmOverride(item.id),
    onSuccess: async () => {
      setDone('confirmed');
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      slug ? deleteOverride(slug, item.field) : Promise.reject(new Error('no slug')),
    onSuccess: async () => {
      setDone('deleted');
      await refresh();
    },
  });
  const failed = confirm.error ?? remove.error;

  return (
    <li className="rounded-card border border-border bg-surface p-4 shadow-card">
      <h3 className="font-semibold">{t('review.itemTitle', { trail: trailName, field })}</h3>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
        <dt className="text-text-muted">{t('review.overrideValue')}</dt>
        <dd>
          <ValueText value={item.value} />
        </dd>
        <dt className="text-text-muted">{t('review.osmValue')}</dt>
        <dd>
          <ValueText value={item.current_value} />
        </dd>
        <dt className="text-text-muted">{t('review.reason')}</dt>
        <dd className="break-words">{item.reason}</dd>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          onClick={() => confirm.mutate()}
          disabled={confirm.isPending || remove.isPending || done !== null}
          aria-label={t('review.confirmFor', { trail: trailName, field })}
        >
          {t('review.confirm')}
        </Button>
        <Button
          variant="danger"
          onClick={() => remove.mutate()}
          disabled={!slug || confirm.isPending || remove.isPending || done !== null}
          aria-label={t('review.deleteFor', { trail: trailName, field })}
        >
          {t('review.delete')}
        </Button>
      </div>
      <div aria-live="polite">
        {failed ? (
          <p role="alert" className="mt-2 font-semibold text-critical-text">
            {t(`errors.${errorKey(failed)}`)}
          </p>
        ) : null}
        {done && !failed ? <p className="mt-2">{t(`review.${done}`)}</p> : null}
      </div>
    </li>
  );
}

/** The `needs_review` tab: corrections whose trail changed in OSM since they were made. */
export function ReviewList() {
  const t = useTranslations('admin-overrides');
  const page = useInfiniteQuery({
    queryKey: reviewKey,
    queryFn: ({ pageParam, signal }) => listNeedsReview(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? null,
  });
  const items = page.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div aria-live="polite">
      <p className="mb-4 text-text-muted">{t('review.intro')}</p>
      {page.isPending ? <Skeleton className="h-32" label={t('loading')} /> : null}
      {page.isError ? (
        <Callout variant="critical" title={t('review.loadFailed')}>
          <p>{t(`errors.${errorKey(page.error)}`)}</p>
          <Button variant="secondary" onClick={() => void page.refetch()}>
            {t('retry')}
          </Button>
        </Callout>
      ) : null}
      {page.isSuccess && items.length === 0 ? (
        <EmptyState illustration="/illustrations/admin.svg" title={t('review.empty')} headingLevel={2} />
      ) : null}
      {items.length > 0 ? (
        <ul className="space-y-3">
          {items.map((item) => (
            <ReviewRow key={item.id} item={item} />
          ))}
        </ul>
      ) : null}
      {page.hasNextPage ? (
        <div className="mt-4">
          <Button
            variant="secondary"
            onClick={() => void page.fetchNextPage()}
            disabled={page.isFetchingNextPage}
          >
            {t('review.loadMore')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

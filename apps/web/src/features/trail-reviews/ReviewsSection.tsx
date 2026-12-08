'use client';

import { Button, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { deleteMyReview, fetchReviews, type Review, type ReviewSort, reviewsKey } from './api';
import { errorKey } from './form';
import { ReviewForm } from './ReviewForm';
import { ReviewItem } from './ReviewItem';
import { Summary } from './Summary';

const titleId = 'trail-reviews-title';

/** Slot of the trail page: reviews summary, list and the user's own review form. */
export function ReviewsSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-reviews');
  const slug = trail.slug;
  const queryClient = useQueryClient();
  const { user, status } = useSession();
  const [sort, setSort] = useState<ReviewSort>('recent');
  const [saved, setSaved] = useState<Review | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [helped, setHelped] = useState<ReadonlySet<string>>(new Set());

  const query = useInfiniteQuery({
    queryKey: reviewsKey(slug, sort),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => fetchReviews(slug, sort, pageParam, signal),
    getNextPageParam: (last) => last.next_cursor,
  });

  const removal = useMutation({
    mutationFn: () => deleteMyReview(slug),
    onSuccess: () => {
      setSaved(null);
      setJustSaved(false);
      setDeleted(true);
      void queryClient.invalidateQueries({ queryKey: ['trail-reviews', slug] });
    },
  });

  const pages = query.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const summary = pages[0]?.summary;
  const fromList = user ? (items.find((item) => item.author.id === user.id) ?? null) : null;
  const own = deleted ? null : (saved ?? fromList);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['trail-reviews', slug] });
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h2 id={titleId} className="text-xl font-semibold">
        {t('title')}
      </h2>

      {query.isPending ? <Skeleton className="h-24" label={t('list.loading')} /> : null}
      {query.isError ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert">{t('errors.loadFailed')}</p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('errors.retry')}
          </Button>
        </div>
      ) : null}
      {summary ? <Summary summary={summary} /> : null}

      {status === 'anonymous' ? (
        <p>
          <Link
            href={`/login?next=${encodeURIComponent(`/trails/${slug}`)}`}
            className="inline-flex min-h-11 items-center font-medium underline"
          >
            {t('gate.login')}
          </Link>
        </p>
      ) : null}
      {status === 'authenticated' ? (
        <ReviewForm
          key={own?.id ?? 'new'}
          slug={slug}
          existing={own}
          deleting={removal.isPending}
          onSaved={(review) => {
            setSaved(review);
            setDeleted(false);
            setJustSaved(true);
            refresh();
          }}
          onDelete={() => removal.mutate()}
        />
      ) : null}
      {removal.error ? (
        <p role="alert" className="font-medium text-critical-text">
          {t(`errors.${errorKey(removal.error)}`)}
        </p>
      ) : null}
      <p role="status">
        {justSaved ? t('form.saved') : deleted && !removal.error ? t('form.deleted') : null}
      </p>

      {summary && summary.count > 0 ? (
        <>
          <div className="flex items-center gap-2">
            <label htmlFor="trail-reviews-sort" className="font-medium">
              {t('list.sortLabel')}
            </label>
            <select
              id="trail-reviews-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value as ReviewSort)}
              className="min-h-11 rounded-md border border-border-strong bg-surface px-3 text-text"
            >
              <option value="recent">{t('list.sortRecent')}</option>
              <option value="helpful">{t('list.sortHelpful')}</option>
            </select>
          </div>
          <ul aria-label={t('list.label')} className="flex flex-col gap-3 p-0">
            {items.map((review) => (
              <ReviewItem
                key={review.id}
                review={review}
                isOwn={user?.id === review.author.id}
                helpedByMe={helped.has(review.id)}
                onHelpful={(id) => setHelped((current) => new Set(current).add(id))}
              />
            ))}
          </ul>
          {query.hasNextPage ? (
            <Button
              variant="secondary"
              className="self-start"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? t('list.loadingMore') : t('list.loadMore')}
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

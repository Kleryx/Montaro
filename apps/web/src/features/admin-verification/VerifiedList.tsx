'use client';

import { Badge, Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { dayToDate, safeSource, verificationKey } from '@/features/trail-verification/api';

import { currentKey, deleteVerification, listKey, listVerified } from './client';
import { errorKey } from './display';
import type { VerifiedTrail } from './schemas';

function Row({
  item,
  onEdit,
}: {
  item: VerifiedTrail;
  onEdit: (hit: { slug: string; name: string }) => void;
}) {
  const t = useTranslations('trail-verification');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const slug = item.slug;
  const name = item.name ?? t('admin.unknown');
  const source = safeSource(item.source_url);
  const remove = useMutation({
    mutationFn: () =>
      slug ? deleteVerification(slug) : Promise.reject(new Error('The trail has no slug.')),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKey }),
        slug ? queryClient.invalidateQueries({ queryKey: currentKey(slug) }) : undefined,
        slug ? queryClient.invalidateQueries({ queryKey: verificationKey(slug) }) : undefined,
      ]);
    },
  });

  return (
    <li className="rounded-card border border-border bg-surface p-4 shadow-card">
      <h3 className="font-semibold">{name}</h3>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
        <dt className="text-text-muted">{t('admin.list.method')}</dt>
        <dd>
          {item.method === 'field' ? t('admin.form.methodField') : t('admin.form.methodOfficial')}
        </dd>
        <dt className="text-text-muted">{t('admin.list.date')}</dt>
        <dd>
          {format.dateTime(dayToDate(item.verified_at), { dateStyle: 'long', timeZone: 'UTC' })}
        </dd>
        {source ? (
          <>
            <dt className="text-text-muted">{t('admin.list.source')}</dt>
            <dd>
              <a
                href={source.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center break-all underline underline-offset-4"
              >
                {source.host}
              </a>
            </dd>
          </>
        ) : null}
        {item.note ? (
          <>
            <dt className="text-text-muted">{t('admin.list.note')}</dt>
            <dd className="break-words whitespace-pre-line">{item.note}</dd>
          </>
        ) : null}
      </dl>
      <p className="mt-2">
        {item.stale ? (
          <Badge tone="warning">
            <span aria-hidden="true" className="mr-1">
              ⚠
            </span>
            {t('admin.list.stale')}
          </Badge>
        ) : (
          <Badge tone="neutral">
            <span aria-hidden="true" className="mr-1">
              ✓
            </span>
            {t('admin.list.current')}
          </Badge>
        )}
      </p>
      {slug ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            type="button"
            aria-label={t('admin.list.editFor', { name })}
            onClick={() => onEdit({ slug, name })}
          >
            {t('admin.list.edit')}
          </Button>
          <Button
            variant="danger"
            type="button"
            disabled={remove.isPending}
            aria-label={t('admin.list.deleteFor', { name })}
            onClick={() => remove.mutate()}
          >
            {t('admin.list.delete')}
          </Button>
        </div>
      ) : null}
      {remove.isError ? (
        <p role="alert" className="mt-2 font-semibold text-critical-text">
          {t(`admin.errors.${errorKey(remove.error)}`)}
        </p>
      ) : null}
    </li>
  );
}

/** Verified trails, newest first; `stale` marks the ones that changed in OSM since. */
export function VerifiedList({
  onEdit,
}: {
  onEdit: (hit: { slug: string; name: string }) => void;
}) {
  const t = useTranslations('trail-verification');
  const query = useInfiniteQuery({
    queryKey: listKey,
    queryFn: ({ pageParam, signal }) => listVerified(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? null,
  });

  let body;
  if (query.isPending) {
    body = <Skeleton className="h-32" label={t('admin.loading')} />;
  } else if (query.isError) {
    body = (
      <Callout variant="critical" title={t('admin.list.loadFailed')}>
        <p>{t(`admin.errors.${errorKey(query.error)}`)}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('admin.retry')}
        </Button>
      </Callout>
    );
  } else {
    const items = query.data.pages.flatMap((page) => page.items);
    body =
      items.length === 0 ? (
        <EmptyState illustration="/illustrations/admin.svg" title={t('admin.list.empty')} headingLevel={3} />
      ) : (
        <>
          <ul className="space-y-3" aria-label={t('admin.list.label')}>
            {items.map((item) => (
              <Row key={item.trail_id} item={item} onEdit={onEdit} />
            ))}
          </ul>
          {query.hasNextPage ? (
            <Button
              variant="secondary"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {t('admin.list.loadMore')}
            </Button>
          ) : null}
        </>
      );
  }

  return (
    <section aria-labelledby="verified-title" className="space-y-3">
      <h2 id="verified-title" className="text-xl font-semibold">
        {t('admin.list.title')}
      </h2>
      {body}
    </section>
  );
}

'use client';

import { Badge, Button, Callout, EmptyState, Input, Select, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { AdminSection } from '@/features/admin-shell/AdminSection';
import { ADMIN_PANEL, ADMIN_TEXTAREA, AdminPageHeader } from '@/features/admin-shell/ui';
import {
  adminListKey,
  adminRouteKey,
  fetchSummitRoute,
  listSummitRoutes,
  reviewSummitRoute,
  SUMMIT_STATUSES,
  type SummitRouteSummary,
  type SummitStatus,
} from '@/features/summit-routes/api';
import { SummitRouteDetails, useRouteTitle } from '@/features/summit-routes/SummitRouteDetails';
import { formatDurationRange, formatLength } from '@/features/trail-page/format';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

const TONE: Record<SummitStatus, 'warning' | 'accent' | 'critical'> = {
  proposed: 'warning',
  approved: 'accent',
  rejected: 'critical',
};

function Review({ id }: { id: string }) {
  const t = useTranslations('summit-routes');
  const queryClient = useQueryClient();
  const noteId = useId();
  const route = useQuery({ queryKey: adminRouteKey(id), queryFn: ({ signal }) => fetchSummitRoute(id, signal) });
  const [note, setNote] = useState<string | null>(null);
  const review = useMutation({
    mutationFn: (decision: SummitStatus) =>
      reviewSummitRoute(id, decision, (note ?? route.data?.review_note ?? '').trim() || null),
    onSuccess: (saved) => {
      queryClient.setQueryData(adminRouteKey(id), saved);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'summit-routes'] });
    },
  });

  if (route.isPending) return <Skeleton className="h-64" label={t('admin.loading')} />;
  if (route.isError) return <Callout variant="critical" title={t('admin.loadError')} />;
  const data = route.data;
  const error =
    review.error instanceof ApiError && review.error.status === 403
      ? t('admin.forbidden')
      : review.isError
        ? t('admin.saveError')
        : null;

  return (
    <div className="grid gap-4">
      <SummitRouteDetails route={data} />
      <section className="grid gap-2" aria-label={t('admin.photos.title')}>
        <h3 className="text-sm font-semibold">
          {t('admin.photos.title')} ({data.photos_count})
        </h3>
        {data.photos.length > 0 ? (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {data.photos.map((photo) =>
              photo.urls ? (
                <li key={photo.id}>
                  <img
                    src={photo.urls.thumb_400}
                    alt={photo.alt_text ?? photo.caption ?? ''}
                    loading="lazy"
                    className="aspect-square w-full rounded-md object-cover"
                  />
                </li>
              ) : null,
            )}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">{t('admin.photos.none')}</p>
        )}
        <p className="text-xs text-text-muted">{t('admin.photos.hint')}</p>
      </section>
      <div className="grid gap-2">
        <label htmlFor={noteId} className="text-sm font-medium">
          {t('admin.note')}
        </label>
        <textarea
          id={noteId}
          className={ADMIN_TEXTAREA}
          rows={2}
          maxLength={1000}
          value={note ?? data.review_note ?? ''}
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            disabled={review.isPending || data.status === 'approved'}
            onClick={() => review.mutate('approved')}
          >
            {t('admin.approve')}
          </Button>
          <Button
            variant="secondary"
            className="min-h-11"
            disabled={review.isPending || data.status === 'rejected'}
            onClick={() => review.mutate('rejected')}
          >
            {t('admin.reject')}
          </Button>
          {data.status !== 'proposed' ? (
            <Button
              variant="ghost"
              className="min-h-11"
              disabled={review.isPending}
              onClick={() => review.mutate('proposed')}
            >
              {t('admin.reopen')}
            </Button>
          ) : null}
        </div>
        <div role="status">
          {review.isPending ? <p className="text-sm">{t('admin.saving')}</p> : null}
          {review.isSuccess ? (
            <p className="text-sm">
              {t(`admin.saved.${review.data.status}`)}{' '}
              {review.data.status === 'approved' && review.data.trail_slug ? (
                <Link href={`/trails/${review.data.trail_slug}`} className="font-medium underline">
                  {t('admin.openTrail')}
                </Link>
              ) : null}
            </p>
          ) : null}
          {error ? <Callout variant="critical" title={error} /> : null}
        </div>
      </div>
    </div>
  );
}

function Row({
  item,
  open,
  onToggle,
}: {
  item: SummitRouteSummary;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('summit-routes');
  const format = useFormatter();
  const title = useRouteTitle();
  const facts = [
    formatLength(item.length_m, format.number),
    item.ascent_m === null ? null : `+${format.number(item.ascent_m)} m`,
    item.duration_s === null ? null : formatDurationRange(item.duration_s),
    t('legs', { count: item.legs.length }),
    item.max_sac,
  ].filter(Boolean);
  return (
    <li className={`${ADMIN_PANEL} ${open ? 'border-brand' : ''}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title(item)}</span>
          <span className="block text-sm text-text-muted tabular-nums">{facts.join(' · ')}</span>
        </span>
        <Badge tone={TONE[item.status]}>{t(`statuses.${item.status}`)}</Badge>
        <span aria-hidden="true" className="text-text-muted">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {item.status === 'approved' && item.trail_slug ? (
        <Link href={`/trails/${item.trail_slug}`} className="mt-2 inline-block text-sm font-medium underline">
          {t('admin.openTrail')}
        </Link>
      ) : null}
      {open ? (
        <div className="mt-4 border-t border-border pt-4">
          <Review id={item.id} />
        </div>
      ) : null}
    </li>
  );
}

/** Editors approve or reject the ascents the pipeline proposed; only approved ones are public. */
export function SummitRoutesAdmin() {
  const t = useTranslations('summit-routes');
  const [status, setStatus] = useState<SummitStatus | 'all'>('proposed');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: adminListKey(status, q),
    queryFn: ({ signal }) => listSummitRoutes(status, q, signal),
  });
  const counts = list.data?.counts ?? {};

  // One group per peak, in the order the API gives (by peak name, then length).
  const groups: Array<{ peak: string; items: SummitRouteSummary[] }> = [];
  for (const item of list.data?.items ?? []) {
    const peak = `${item.peak_name ?? t('unknownPeak')}${item.peak_ele_m ? ` (${Math.round(item.peak_ele_m)} m)` : ''}`;
    const last = groups[groups.length - 1];
    if (last && last.peak === peak) last.items.push(item);
    else groups.push({ peak, items: [item] });
  }

  return (
    <AdminSection path="trails/summit-routes">
      <div className="grid gap-4">
        <AdminPageHeader title={t('admin.title')} description={t('admin.intro')} />
        <form
          className="flex flex-wrap items-end gap-3"
          aria-label={t('admin.filters')}
          onSubmit={(event) => event.preventDefault()}
        >
          <Select
            label={t('admin.status')}
            value={status}
            onValueChange={(value) => setStatus(value as SummitStatus | 'all')}
            options={[
              { value: 'all', label: t('admin.all') },
              ...SUMMIT_STATUSES.map((value) => ({
                value,
                label: `${t(`statuses.${value}`)} (${counts[value] ?? 0})`,
              })),
            ]}
          />
          <Input label={t('admin.search')} value={q} onChange={(event) => setQ(event.target.value)} />
        </form>
        <div aria-live="polite" className="grid gap-4">
          {list.isPending ? <Skeleton className="h-32" label={t('admin.loading')} /> : null}
          {list.isError ? (
            <Callout variant="critical" title={t('admin.loadError')}>
              <Button variant="secondary" onClick={() => void list.refetch()}>
                {t('admin.retry')}
              </Button>
            </Callout>
          ) : null}
          {list.isSuccess && groups.length === 0 ? (
            <EmptyState title={t('admin.empty')} headingLevel={2} />
          ) : null}
          {groups.map((group) => (
            <section key={group.peak} className="grid gap-2">
              <h2 className="text-lg font-semibold">{group.peak}</h2>
              <ul className="grid gap-2">
                {group.items.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    open={openId === item.id}
                    onToggle={() => setOpenId(openId === item.id ? null : item.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </AdminSection>
  );
}

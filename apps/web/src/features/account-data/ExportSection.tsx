'use client';

import { Badge, Button, Callout, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { API_URL } from '@/lib/api';

import { exportsKey, fetchExports, requestExport } from './client';
import { accountDataErrorKey } from './errors';
import type { ExportItem } from './schemas';

export const EXPORT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const EXPORT_POLL_MS = 10_000;
// Longest delay setTimeout accepts.
const MAX_TIMER_MS = 2_147_483_647;

const TONES = {
  queued: 'neutral',
  running: 'accent',
  ready: 'brand',
  failed: 'critical',
  expired: 'neutral',
} as const;

function isActive(item: ExportItem) {
  return item.status === 'queued' || item.status === 'running';
}

/** When the next export may be requested, from the most recent request; `null` if none. */
function nextRequestAt(items: ExportItem[], localRequestAt: number | null): number | null {
  const times = items.map((item) => Date.parse(item.created_at)).filter((ms) => !Number.isNaN(ms));
  if (localRequestAt !== null) times.push(localRequestAt);
  if (times.length === 0) return null;
  return Math.max(...times) + EXPORT_COOLDOWN_MS;
}

/** Re-renders when `target` is reached, so a disabled button comes back after 24 h. */
function useReached(target: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (target === null) return;
    const remaining = target - Date.now();
    if (remaining <= 0) {
      setNow(Date.now());
      return;
    }
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [target, now]);
  return target !== null && Date.now() >= target;
}

export function ExportSection() {
  const t = useTranslations('account-data');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [localRequestAt, setLocalRequestAt] = useState<number | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const [requested, setRequested] = useState(false);

  const exports = useQuery({
    queryKey: exportsKey,
    queryFn: ({ signal }) => fetchExports(signal),
    // While an export is queued or running the list is refreshed every 10 s.
    refetchInterval: (query) => (query.state.data?.items.some(isActive) ? EXPORT_POLL_MS : false),
  });

  const items = exports.data?.items ?? [];
  const next = nextRequestAt(items, localRequestAt);
  const cooledDown = useReached(next);
  const blocked = next !== null && !cooledDown;

  const request = useMutation({
    mutationFn: requestExport,
    onMutate: () => {
      setAlert(null);
      setRequested(false);
    },
    onSuccess: async () => {
      setLocalRequestAt(Date.now());
      setRequested(true);
      await queryClient.invalidateQueries({ queryKey: exportsKey });
    },
    onError: async (failure) => {
      setAlert(t(`errors.${accountDataErrorKey(failure)}`));
      await queryClient.invalidateQueries({ queryKey: exportsKey });
    },
  });

  const when = (iso: string | number) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <section aria-labelledby="export-title" className="flex flex-col gap-4">
      <h2 id="export-title" className="text-xl font-semibold">
        {t('export.title')}
      </h2>
      <p>{t('export.intro')}</p>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {requested && !alert ? <Callout title={t('export.requested')} /> : null}
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          className="self-start"
          disabled={request.isPending || blocked || exports.isPending}
          onClick={() => request.mutate()}
        >
          {request.isPending ? t('export.requesting') : t('export.request')}
        </Button>
        {blocked && next !== null ? <p>{t('export.nextRequest', { date: when(next) })}</p> : null}
      </div>
      <h3 className="text-lg font-semibold">{t('export.listTitle')}</h3>
      {exports.isPending ? <Skeleton className="h-24" label={t('export.loading')} /> : null}
      {exports.isError ? (
        <Callout variant="critical" title={t('export.loadError')}>
          {t(`errors.${accountDataErrorKey(exports.error)}`)}
        </Callout>
      ) : null}
      {exports.isSuccess && items.length === 0 ? <p>{t('export.empty')}</p> : null}
      {items.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
            >
              <div className="flex flex-col gap-1">
                <span>
                  <Badge tone={TONES[item.status]}>{t(`export.status.${item.status}`)}</Badge>
                </span>
                <span>{t('export.created', { date: when(item.created_at) })}</span>
                <span>
                  {item.expires_at
                    ? t('export.expires', { date: when(item.expires_at) })
                    : t('export.unknownExpiry')}
                </span>
              </div>
              {item.status === 'ready' && item.download_url ? (
                <Button asChild variant="secondary">
                  <a
                    href={new URL(item.download_url, API_URL).href}
                    aria-label={t('export.downloadLabel', { date: when(item.created_at) })}
                  >
                    {t('export.download')}
                  </a>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

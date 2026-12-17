'use client';

import { buttonVariants, Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { ApiError } from '@/lib/api';

import { fetchLiveShare, liveShareKey } from './client';
import { LiveMap } from './LiveMap';
import type { PublicLiveShare } from './schemas';
import { formatClock, minutesSince, REFRESH_MS, STALE_AFTER_MINUTES } from './time';

/** A clock that ticks every `intervalMs`, so ages and the warning stay current between requests. */
function useClock(intervalMs: number, floor: number): number {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return Math.max(tick, floor);
}

const LOW_BATTERY = 15;

/** Public page for the person who got the link: last position, its age and what to do if worried. */
export function LiveView({ token }: { token: string }) {
  const t = useTranslations('live-view');
  const query = useQuery({
    queryKey: liveShareKey(token),
    queryFn: ({ signal }) => fetchLiveShare(token, signal),
    staleTime: 0,
    // A per-share link that ended stays ended; a fixed link (#1289) keeps asking while nothing is
    // shared, so the map appears within 5 s of the next start, without a refresh.
    refetchInterval: (state) =>
      state.state.data?.status === 'ended' || state.state.data?.status === 'expired'
        ? false
        : REFRESH_MS,
    refetchIntervalInBackground: true,
    retry: false,
  });
  const now = useClock(15_000, query.dataUpdatedAt);
  const share = query.data;
  const invalid = query.error instanceof ApiError && query.error.status === 404;

  let body;
  if (invalid) {
    body = <Callout variant="warning" title={t('invalid')} />;
  } else if (!share) {
    body = query.isError ? (
      <div className="flex flex-col items-start gap-3">
        <Callout variant="critical" title={t('loadFailed')} />
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    ) : (
      <p role="status">{t('loading')}</p>
    );
  } else if (share.status === 'not_sharing') {
    body = <NotSharing />;
  } else if (share.status !== 'active') {
    body = <Ended share={share} />;
  } else {
    body = <Active share={share} now={now} refreshFailed={query.isError} />;
  }

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4">
      {body}
      <EmergencyNote />
    </div>
  );
}

/** Always visible, in every state of the page. */
function EmergencyNote() {
  const t = useTranslations('live-view');
  return (
    <section
      aria-label={t('emergency.label')}
      className="flex flex-col gap-3 rounded-md border border-border-strong p-4"
    >
      <p className="font-medium">{t('emergency.text')}</p>
      <a href="tel:112" className={`${buttonVariants({ variant: 'danger', size: 'lg' })} w-full`}>
        {t('emergency.call')}
      </a>
    </section>
  );
}

/** A fixed link while its owner shares nothing: no name, no position, no time (#1289). */
function NotSharing() {
  const t = useTranslations('live-view');
  return (
    <>
      <Title label={null} />
      <p role="status" className="text-lg font-medium">
        {t('notSharing')}
      </p>
      <p className="text-sm text-text-muted">{t('notSharingHint')}</p>
    </>
  );
}

function Ended({ share }: { share: PublicLiveShare }) {
  const t = useTranslations('live-view');
  return (
    <>
      <Title label={share.label} />
      <p role="status" className="text-lg font-medium">
        {t('ended')}
      </p>
    </>
  );
}

function Title({ label }: { label: string | null }) {
  const t = useTranslations('live-view');
  return <h1 className="text-2xl font-bold break-words">{label?.trim() || t('title')}</h1>;
}

function Active({
  share,
  now,
  refreshFailed,
}: {
  share: PublicLiveShare;
  now: number;
  refreshFailed: boolean;
}) {
  const t = useTranslations('live-view');
  const last = share.last_position;
  const minutes = last ? minutesSince(last.recorded_at, now) : null;
  const clock = last ? formatClock(last.recorded_at) : null;
  const stale = minutes !== null && minutes > STALE_AFTER_MINUTES;

  return (
    <>
      <Title label={share.label} />
      <div aria-label={t('map.label')} className="h-[55dvh] min-h-72">
        <LiveMap share={share} />
      </div>
      <Legend
        hasTrack={share.track !== null}
        planName={share.plan?.name ?? null}
        hasPlan={!!share.plan}
      />

      {stale ? <Callout variant="warning" title={t('stale', { n: minutes })} /> : null}
      {refreshFailed ? (
        <p role="status" className="text-sm">
          {t('refreshFailed')}
        </p>
      ) : null}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border border-border p-4">
        <dt className="font-medium">{t('status.label')}</dt>
        <dd>{t('status.active')}</dd>
        <dt className="font-medium">{t('position.label')}</dt>
        <dd data-testid="last-position">
          {last && minutes !== null && clock
            ? minutes === 0
              ? t('position.now', { time: clock })
              : t('position.ago', { n: minutes, time: clock })
            : t('position.none')}
        </dd>
        {last ? (
          <>
            <dt className="font-medium">{t('coordinates.label')}</dt>
            <dd>
              {last.lat.toFixed(5)}, {last.lon.toFixed(5)}
              {last.accuracy_m !== null
                ? ` (${t('coordinates.accuracy', { value: Math.round(last.accuracy_m) })})`
                : ''}
            </dd>
          </>
        ) : null}
        <dt className="font-medium">{t('battery.label')}</dt>
        <dd>
          {last && last.battery_pct !== null
            ? `${Math.round(last.battery_pct)}%${last.battery_pct <= LOW_BATTERY ? ` (${t('battery.low')})` : ''}`
            : t('battery.unknown')}
        </dd>
      </dl>
    </>
  );
}

/** Line styles are explained in words and by pattern, so colour is never the only cue. */
function Legend({
  hasTrack,
  hasPlan,
  planName,
}: {
  hasTrack: boolean;
  hasPlan: boolean;
  planName: string | null;
}) {
  const t = useTranslations('live-view');
  return (
    <ul aria-label={t('legend.label')} className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <li className="flex items-center gap-2">
        <svg width="24" height="12" aria-hidden="true">
          <circle cx="12" cy="6" r="5" fill="#d62828" stroke="#fff" strokeWidth="2" />
        </svg>
        {t('legend.position')}
      </li>
      {hasTrack ? (
        <li className="flex items-center gap-2">
          <svg width="24" height="12" aria-hidden="true">
            <line x1="0" y1="6" x2="24" y2="6" stroke="#1d4ed8" strokeWidth="5" />
          </svg>
          {t('legend.track')}
        </li>
      ) : null}
      {hasPlan ? (
        <li className="flex items-center gap-2">
          <svg width="24" height="12" aria-hidden="true">
            <line
              x1="0"
              y1="6"
              x2="24"
              y2="6"
              stroke="#7c3aed"
              strokeWidth="3"
              strokeDasharray="6 6"
            />
          </svg>
          {planName ? t('legend.planNamed', { name: planName }) : t('legend.plan')}
        </li>
      ) : null}
    </ul>
  );
}

'use client';

import { Button, Callout, Dialog } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  fetchLiveLink,
  liveLinkKey,
  type LivePosition,
  type LiveShare,
  regenerateLiveLink,
  SEND_EVERY_MS,
  sendLivePositions,
  smsLink,
  startLiveShare,
  stopLiveShare,
  whatsappLink,
} from './live';
import { formatTime, type Position } from './share';

type State =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'active'; share: LiveShare }
  | { kind: 'stopping'; share: LiveShare }
  | { kind: 'stopped' }
  | { kind: 'ended' }
  | { kind: 'signin' }
  | { kind: 'error'; message: string };

type Gps = 'waiting' | 'ok' | 'denied' | 'unavailable';

/**
 * Live location sharing from the emergency screen (#1028). Nothing starts on its own: the person
 * presses the button, the browser asks for the location, and the person sends the link (SMS,
 * WhatsApp, share sheet or copy). 112 does not receive it automatically. It can be stopped at
 * any time; otherwise it ends by itself after 4 hours.
 */
export function LiveShareSection({ lastPosition }: { lastPosition: Position | null }) {
  const t = useTranslations('emergency.live');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [gps, setGps] = useState<Gps>('waiting');
  const [lastSent, setLastSent] = useState<Date | null>(null);
  const [latest, setLatest] = useState<LivePosition | null>(null);
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const buffer = useRef<LivePosition[]>([]);
  const queryClient = useQueryClient();
  // The fixed link (#1289), shown even while nothing is shared. Signed out (401): not shown.
  const link = useQuery({
    queryKey: liveLinkKey,
    queryFn: ({ signal }) => fetchLiveLink(signal),
    retry: false,
  });
  const linkStatus = link.error instanceof ApiError ? link.error.status : null;
  const regenerate = useMutation({
    mutationFn: regenerateLiveLink,
    onSuccess: (next) => {
      queryClient.setQueryData(liveLinkKey, next);
      setMessage(t('regenerated'));
    },
    onError: () => setMessage(t('regenerateFailed')),
  });
  function askRegenerate() {
    if (window.confirm(t('regenerateConfirm'))) {
      setMessage('');
      regenerate.mutate();
    }
  }

  const shareId = state.kind === 'active' ? state.share.id : null;

  // While the share is active: follow the position and send what came in every 15 s.
  useEffect(() => {
    if (!shareId) return;
    if (!('geolocation' in navigator)) {
      setGps('unavailable');
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (result) => {
        const point = {
          lat: result.coords.latitude,
          lon: result.coords.longitude,
          accuracy: result.coords.accuracy,
          at: new Date(result.timestamp),
        };
        buffer.current.push(point);
        setLatest(point);
        setGps('ok');
      },
      (error) => setGps(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 30_000, maximumAge: 10_000 },
    );
    let sending = false;
    const flush = async () => {
      if (sending || buffer.current.length === 0) return;
      sending = true;
      const batch = buffer.current.splice(0);
      try {
        await sendLivePositions(shareId, batch);
        setLastSent(new Date());
      } catch (error) {
        if (error instanceof ApiError && (error.code === 'share_ended' || error.status === 410)) {
          setState({ kind: 'ended' });
        } else {
          // Kept for the next try (rate limit, no signal): nothing is lost or shown as sent.
          buffer.current.unshift(...batch);
        }
      } finally {
        sending = false;
      }
    };
    const timer = window.setInterval(() => void flush(), SEND_EVERY_MS);
    const first = window.setTimeout(() => void flush(), 2_000);
    return () => {
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, [shareId]);

  async function start() {
    setMessage('');
    setGps('waiting');
    setLastSent(null);
    buffer.current = [];
    setState({ kind: 'starting' });
    try {
      setState({ kind: 'active', share: await startLiveShare(t('label')) });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setState({ kind: 'signin' });
      else setState({ kind: 'error', message: t('startFailed') });
    }
  }

  async function stop() {
    if (state.kind !== 'active') return;
    const share = state.share;
    setState({ kind: 'stopping', share });
    try {
      await stopLiveShare(share.id);
      setState({ kind: 'stopped' });
    } catch (error) {
      if (error instanceof ApiError && error.status === 410) setState({ kind: 'stopped' });
      else {
        setState({ kind: 'active', share });
        setMessage(t('stopFailed'));
      }
    }
  }

  const share = state.kind === 'active' || state.kind === 'stopping' ? state.share : null;
  // While sharing, the fixed link if there is one (a new one made meanwhile wins over the one the
  // share started with); otherwise the share's own link.
  const shareUrl = share ? (link.data?.url ?? share.share_url) : (link.data?.url ?? '');
  const text = share
    ? t('message', { link: shareUrl })
    : shareUrl
      ? t('fixedMessage', { link: shareUrl })
      : '';
  const regenerateButton = link.data ? (
    <Button
      variant="ghost"
      onClick={askRegenerate}
      disabled={regenerate.isPending}
      className="self-start"
    >
      {regenerate.isPending ? t('regenerating') : t('regenerate')}
    </Button>
  ) : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(t('copied'));
    } catch {
      setMessage(t('copyFailed'));
    }
  }

  async function nativeShare() {
    if (typeof navigator.share !== 'function') return copy();
    try {
      await navigator.share({ text });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy();
    }
  }

  const fallback = latest ?? lastPosition;

  return (
    <section aria-labelledby="live-title" className="flex flex-col gap-3">
      <h2 id="live-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p>{t('intro')}</p>

      {share ? (
        <div className="flex flex-col gap-4 rounded-md border-2 border-critical-strong p-4">
          <p className="flex items-center gap-2 font-semibold">
            <span aria-hidden="true" className="size-3 rounded-full bg-critical-strong" />
            {t('active')}
          </p>
          <p role="status" className="text-sm">
            {gps === 'waiting' ? t('gpsWaiting') : null}
            {gps === 'ok'
              ? lastSent
                ? t('lastSent', { time: formatTime(lastSent) })
                : t('gpsOk')
              : null}
          </p>
          {gps === 'denied' || gps === 'unavailable' ? (
            <Callout variant="warning" title={t('noGpsTitle')}>
              {gps === 'denied' ? t('gpsDenied') : t('gpsUnavailable')}{' '}
              {fallback
                ? t('fallback', {
                    lat: fallback.lat.toFixed(6),
                    lon: fallback.lon.toFixed(6),
                    time: formatTime(fallback.at),
                  })
                : null}
            </Callout>
          ) : null}
          <div>
            <p className="text-sm font-medium uppercase tracking-wide">{t('link')}</p>
            <p className="break-all font-mono text-sm">{shareUrl}</p>
          </div>
          <p className="text-sm">{t('sendHint')}</p>
          <div className="flex flex-wrap gap-3">
            <a
              href={smsLink(text)}
              className="inline-flex min-h-11 items-center rounded-control border-2 border-border px-4 font-semibold"
            >
              {t('sms')}
            </a>
            <a
              href={whatsappLink(text)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center rounded-control border-2 border-border px-4 font-semibold"
            >
              {t('whatsapp')}
            </a>
            <Button variant="secondary" onClick={() => void copy()}>
              {t('copy')}
            </Button>
            <Button variant="secondary" onClick={() => void nativeShare()}>
              {t('share')}
            </Button>
          </div>
          {regenerateButton}
          <Button
            variant="secondary"
            className="border-2 border-critical-strong"
            onClick={() => void stop()}
            disabled={state.kind === 'stopping'}
          >
            {state.kind === 'stopping' ? t('stopping') : t('stop')}
          </Button>
          <p className="text-sm text-text-muted">{t('autoEnd')}</p>
        </div>
      ) : (
        <>
          {link.data ? (
            <div className="flex flex-col gap-3 rounded-md border border-border p-4">
              <div>
                <p className="text-sm font-medium uppercase tracking-wide">{t('fixedLink')}</p>
                <p className="break-all font-mono text-sm">{link.data.url}</p>
              </div>
              <p className="text-sm">{t('fixedHint')}</p>
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => void copy()}>
                  {t('copy')}
                </Button>
                <Button variant="secondary" onClick={() => void nativeShare()}>
                  {t('share')}
                </Button>
              </div>
              {regenerateButton}
            </div>
          ) : linkStatus === 503 ? (
            <p className="text-sm text-text-muted">{t('linkNotConfigured')}</p>
          ) : link.isError && linkStatus !== 401 ? (
            <p role="alert" className="text-sm">
              {t('linkLoadFailed')}
            </p>
          ) : null}
          <Button
            variant="secondary"
            className="h-auto min-h-16 w-full py-4 text-xl font-bold leading-tight border-2 border-critical-strong"
            onClick={() => setConfirming(true)}
            disabled={state.kind === 'starting'}
          >
            {state.kind === 'starting' ? t('starting') : t('start')}
          </Button>
          <Dialog
            open={confirming}
            onOpenChange={setConfirming}
            title={t('confirm.title')}
            description={t('confirm.body')}
            closeLabel={t('confirm.close')}
          >
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>{t('confirm.sent')}</li>
              <li>{t('confirm.stops')}</li>
              <li>{t('confirm.private')}</li>
            </ul>
            <div className="mt-4 flex flex-wrap justify-end gap-3">
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                {t('confirm.cancel')}
              </Button>
              <Button
                onClick={() => {
                  setConfirming(false);
                  void start();
                }}
              >
                {t('confirm.start')}
              </Button>
            </div>
          </Dialog>
        </>
      )}

      <div role="status" className="text-sm">
        {state.kind === 'stopped' ? <p>{t('stopped')}</p> : null}
        {state.kind === 'ended' ? <p>{t('ended')}</p> : null}
        {state.kind === 'error' ? <p>{state.message}</p> : null}
        {state.kind === 'signin' ? (
          <p>
            {t('signin')}{' '}
            <Link href="/login?next=/safety" className="font-semibold underline">
              {t('signinLink')}
            </Link>
          </p>
        ) : null}
        {message ? <p>{message}</p> : null}
      </div>
      <p className="text-sm text-text-muted">{t('privacy')}</p>
    </section>
  );
}

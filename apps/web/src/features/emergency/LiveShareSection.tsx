'use client';

import { Button, Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  type LivePosition,
  type LiveShare,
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
  const buffer = useRef<LivePosition[]>([]);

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
  const text = share ? t('message', { link: share.share_url }) : '';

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
            <p className="break-all font-mono text-sm">{share.share_url}</p>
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
        <Button
          variant="secondary"
          className="h-auto min-h-16 w-full py-4 text-xl font-bold leading-tight border-2 border-critical-strong"
          onClick={() => void start()}
          disabled={state.kind === 'starting'}
        >
          {state.kind === 'starting' ? t('starting') : t('start')}
        </Button>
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

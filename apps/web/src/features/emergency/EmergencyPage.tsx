'use client';

import { Button, buttonVariants, Callout } from '@montaro/ui';
import { describePosition } from '@montaro/geo';
import { CONTACTS } from '@montaro/safety-data';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { fetchLandmarks } from './landmarks';
import { formats, formatTime, type Position, shareText } from './share';

type Status = 'idle' | 'locating' | 'denied' | 'unavailable';

const bigButton = 'min-h-16 w-full text-xl font-bold';

type Landmarks = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; text: string };

export function EmergencyPage() {
  const t = useTranslations('emergency');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const [landmarks, setLandmarks] = useState<Landmarks>({ state: 'loading' });
  const [status, setStatus] = useState<Status>('idle');
  const [position, setPosition] = useState<Position | null>(null);
  const [message, setMessage] = useState('');

  function locate() {
    if (!('geolocation' in navigator)) {
      setStatus('unavailable');
      return;
    }
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setPosition({
          lat: result.coords.latitude,
          lon: result.coords.longitude,
          accuracy: result.coords.accuracy,
          at: new Date(result.timestamp),
        });
        setStatus('idle');
      },
      (error) => setStatus(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }

  useEffect(() => {
    if (!position) return;
    const controller = new AbortController();
    setLandmarks({ state: 'loading' });
    fetchLandmarks(position, controller.signal)
      .then((pois) => {
        const { text } = describePosition(
          { lon: position.lon, lat: position.lat, accuracy_m: position.accuracy },
          pois,
          locale,
        );
        setLandmarks(text ? { state: 'ready', text } : { state: 'failed' });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLandmarks({ state: 'failed' });
      });
    return () => controller.abort();
  }, [position, locale]);

  const description = landmarks.state === 'ready' ? landmarks.text : '';
  const text = position
    ? shareText(
        position,
        (values) => t('share.text', values as Record<string, string>),
        description,
      )
    : '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(t('share.copied'));
    } catch {
      setMessage(t('share.copyFailed'));
    }
  }

  async function share() {
    if (typeof navigator.share !== 'function') return copy();
    try {
      await navigator.share({ text });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy();
    }
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <h1 className="text-3xl font-bold">{t('title')}</h1>

      <section aria-label={t('call.title')} className="flex flex-col gap-3">
        {CONTACTS.map((contact) => (
          <a
            key={contact.id}
            href={contact.tel}
            className={`${buttonVariants({ variant: 'danger', size: 'lg' })} ${bigButton} flex-col`}
          >
            <span>{t(`contacts.${contact.id}.action`)}</span>
            <span className="text-base font-medium">{contact.phone}</span>
          </a>
        ))}
      </section>

      <Callout variant="info" title={t('guide.title')}>
        {t('guide.text')}
      </Callout>

      <section aria-labelledby="position-title" className="flex flex-col gap-3">
        <h2 id="position-title" className="text-xl font-semibold">
          {t('position.title')}
        </h2>
        <Button
          variant="secondary"
          className={bigButton}
          onClick={locate}
          disabled={status === 'locating'}
        >
          {status === 'locating' ? t('position.locating') : t('position.show')}
        </Button>
        <div role="status">
          {status === 'denied' ? <p>{t('position.denied')}</p> : null}
          {status === 'unavailable' ? <p>{t('position.unavailable')}</p> : null}
        </div>
        {position ? (
          <PositionDetails
            position={position}
            landmarks={landmarks}
            onCopy={() => void copy()}
            onShare={() => void share()}
          />
        ) : null}
        <p role="status" className="text-sm">
          {message}
        </p>
      </section>

      <nav aria-label={t('links.nav')} className="flex flex-col gap-1">
        <Link href="/safety/alerts" className="flex min-h-11 items-center underline">
          {t('links.alerts')}
        </Link>
        <Link href="/safety/trip-plans" className="flex min-h-11 items-center underline">
          {t('links.tripPlans')}
        </Link>
      </nav>

      <p className="text-sm text-text-muted">{t('offlineNote')}</p>
    </div>
  );
}

function PositionDetails({
  position,
  landmarks,
  onCopy,
  onShare,
}: {
  position: Position;
  landmarks: Landmarks;
  onCopy: () => void;
  onShare: () => void;
}) {
  const t = useTranslations('emergency');
  const f = formats(position);
  const rows: [string, string][] = [
    [t('position.decimal'), f.decimal],
    [t('position.dms'), f.dms],
    [t('position.utm'), f.utm],
    [t('position.accuracy'), t('position.meters', { value: Math.round(position.accuracy) })],
    [t('position.time'), formatTime(position.at)],
  ];
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-medium">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p role="status" data-testid="position-description">
        {landmarks.state === 'loading' ? t('position.landmarksLoading') : null}
        {landmarks.state === 'failed' ? t('position.noLandmarks') : null}
        {landmarks.state === 'ready' ? landmarks.text : null}
      </p>
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onCopy}>
          {t('share.copy')}
        </Button>
        <Button onClick={onShare}>{t('share.send')}</Button>
      </div>
    </div>
  );
}

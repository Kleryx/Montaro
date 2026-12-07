'use client';

import { Button, buttonVariants, Callout } from '@montaro/ui';
import { CONTACTS } from '@montaro/safety-data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';

import { formats, formatTime, type Position, shareText } from './share';

type Status = 'idle' | 'locating' | 'denied' | 'unavailable';

const bigButton = 'min-h-16 w-full text-xl font-bold';

export function EmergencyPage() {
  const t = useTranslations('emergency');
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

  const text = position
    ? shareText(position, (values) => t('share.text', values as Record<string, string>))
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
  onCopy,
  onShare,
}: {
  position: Position;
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
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onCopy}>
          {t('share.copy')}
        </Button>
        <Button onClick={onShare}>{t('share.send')}</Button>
      </div>
    </div>
  );
}

'use client';

import { Button, Callout } from '@montaro/ui';
import { describePosition } from '@montaro/geo';
import { CONTACTS } from '@montaro/safety-data';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { fetchLandmarks } from './landmarks';
import { ContactSources } from './ContactSources';
import { LiveShareSection } from './LiveShareSection';
import { SavedAreaAlerts } from './SavedAreaAlerts';
import { SafetySections } from './SafetySections';
import { TripPlanShare } from './TripPlanShare';
import {
  ageMinutes,
  altitudeOf,
  formats,
  formatTime,
  isImprecise,
  isStale,
  type Position,
  shareText,
} from './share';

type Status = 'idle' | 'locating' | 'denied' | 'unavailable';

const bigButton = 'h-auto min-h-16 w-full gap-1 py-4 text-xl font-bold leading-tight';

/**
 * The slow pulse around the 112 icon (#1026): it draws the eye without hurrying anyone, and it
 * stops when the system asks for reduced motion.
 */
const PULSE_CSS = `
@keyframes emergency-pulse {
  0% { transform: scale(1); opacity: 0.6; }
  70% { transform: scale(1.55); opacity: 0; }
  100% { transform: scale(1.55); opacity: 0; }
}
.emergency-pulse { animation: emergency-pulse 2.8s ease-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .emergency-pulse { animation: none; opacity: 0; }
}
`;

function PhoneIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

/** One call button: a large red card with the icon, what it does, the number and who answers. */
function CallButton({ contact }: { contact: (typeof CONTACTS)[number] }) {
  const t = useTranslations('emergency');
  const pulse = contact.id === '112';
  return (
    <a
      href={contact.tel}
      className="flex min-h-24 w-full min-w-0 items-center gap-3 rounded-card bg-critical-strong px-4 py-4 min-[360px]:gap-4 min-[360px]:px-5 text-on-critical-strong shadow-card transition hover:shadow-raised focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-critical-strong active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <span className="relative grid size-12 shrink-0 place-items-center rounded-full bg-white/20 min-[360px]:size-14">
        {pulse ? (
          <span
            aria-hidden="true"
            className="emergency-pulse absolute inset-0 rounded-full border-2 border-white"
          />
        ) : null}
        <PhoneIcon />
      </span>
      <span className="flex min-w-0 flex-col items-start text-left">
        <span className="text-base font-semibold">{t(`contacts.${contact.id}.action`)}</span>
        <span className="whitespace-nowrap text-2xl font-extrabold leading-tight tracking-wide tabular-nums min-[400px]:text-3xl">
          {contact.phone}
        </span>
        <span className="text-sm opacity-90">{t(`sources.contacts.${contact.id}`)}</span>
      </span>
    </a>
  );
}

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
          altitude: result.coords.altitude,
          altitudeAccuracy: result.coords.altitudeAccuracy,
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

  const altitude = position ? altitudeOf(position) : null;
  const description = [
    altitude === null ? '' : t('share.altitude', { value: altitude }),
    landmarks.state === 'ready' ? landmarks.text : '',
  ]
    .filter(Boolean)
    .join(' ');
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
    <div className="mx-auto flex max-w-page flex-col gap-6">
      <h1 className="text-3xl font-bold">{t('title')}</h1>

      <style>{PULSE_CSS}</style>
      <section aria-label={t('call.title')} className="grid gap-3 sm:grid-cols-2">
        {CONTACTS.map((contact) => (
          <CallButton key={contact.id} contact={contact} />
        ))}
      </section>

      <TripPlanShare />

      <LiveShareSection lastPosition={position} />

      <Callout variant="info" title={t('guide.title')}>
        {t('guide.text')}
      </Callout>

      <section aria-labelledby="position-title" className="flex flex-col gap-3">
        <h2 id="position-title" className="text-xl font-semibold">
          {t('position.title')}
        </h2>
        <Button
          variant="secondary"
          className={`${bigButton} flex-row gap-3 border-2 border-critical-strong`}
          onClick={locate}
          disabled={status === 'locating'}
        >
          <PinIcon />
          {status === 'locating'
            ? t('position.locating')
            : position
              ? t('position.refresh')
              : t('position.show')}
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

      <SavedAreaAlerts />

      <SafetySections />

      <ContactSources />

      <p className="text-sm text-text-muted">{t('offlineNote')}</p>
    </div>
  );
}

/** Re-renders every 15 s so the age of the fix stays current on screen. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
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
  const now = useNow();
  const f = formats(position);
  const minutes = ageMinutes(position, now);
  const stale = isStale(position, now);
  const imprecise = isImprecise(position);
  const altitude = altitudeOf(position);
  const altitudeAccuracy =
    typeof position.altitudeAccuracy === 'number' && Number.isFinite(position.altitudeAccuracy)
      ? Math.round(position.altitudeAccuracy)
      : null;

  const altitudeText =
    altitude === null
      ? t('position.unknown')
      : altitudeAccuracy === null
        ? t('position.altitudeValue', { value: altitude })
        : t('position.altitudeWithAccuracy', { value: altitude, accuracy: altitudeAccuracy });
  const ageText =
    minutes === 0 ? t('position.ageNow') : t('position.ageMinutes', { count: minutes });

  const rows: [string, string][] = [
    [t('position.altitude'), altitudeText],
    [t('position.accuracy'), t('position.meters', { value: Math.round(position.accuracy) })],
    [t('position.time'), `${formatTime(position.at)} (${ageText})`],
    [t('position.dms'), f.dms],
    [t('position.utm'), f.utm],
  ];
  return (
    <div className="flex flex-col gap-4 rounded-md border-2 border-border p-4">
      {stale ? (
        <Callout variant="warning" title={t('position.staleTitle')}>
          {t('position.staleText', { count: minutes })}
        </Callout>
      ) : null}
      {imprecise ? (
        <Callout variant="warning" title={t('position.impreciseTitle')}>
          {t('position.impreciseText', { value: Math.round(position.accuracy) })}
        </Callout>
      ) : null}
      <div>
        <p className="text-sm font-medium uppercase tracking-wide">{t('position.decimal')}</p>
        <p
          className="text-3xl font-extrabold leading-tight tabular-nums break-words sm:text-4xl"
          data-testid="position-decimal"
        >
          {f.decimal}
        </p>
      </div>
      <dl className="flex flex-col gap-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm font-medium uppercase tracking-wide">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p role="status" data-testid="position-description">
        {landmarks.state === 'loading' ? t('position.landmarksLoading') : null}
        {landmarks.state === 'failed' ? t('position.noLandmarks') : null}
        {landmarks.state === 'ready' ? landmarks.text : null}
      </p>
      <p className="text-sm">{t('position.readHint')}</p>
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onCopy}>
          {t('share.copy')}
        </Button>
        <Button onClick={onShare}>{t('share.send')}</Button>
      </div>
    </div>
  );
}

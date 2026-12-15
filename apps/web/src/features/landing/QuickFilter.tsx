'use client';

import { useLocale } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { fetchTrailPage, type TrailSummary } from '@/features/explore/api';
import { Link } from '@/i18n/navigation';

import { LandingTrailCard } from './LandingTrailCard';
import { LEVELS, type Level, type QuickChoice, quickParams, TIMES, type Time } from './quickFilter';

const TIMEOUT_MS = 10_000;
const SHOWN = 4;

type Locale = 'ro' | 'en';

/** Texts of the quick filter, in Romanian and English (kept here, in the landing feature). */
const TEXT: Record<
  Locale,
  {
    title: string;
    lead: string;
    time: string;
    level: string;
    zone: string;
    times: Record<Time, string>;
    levels: Record<Level, string>;
    anyZone: string;
    near: string;
    nearBusy: string;
    massifs: string;
    count: (n: number, capped: boolean) => string;
    loading: string;
    error: string;
    denied: string;
    none: string;
    unknownNote: string;
    showAll: string;
    pick: string;
  }
> = {
  ro: {
    title: 'Cât timp ai, cât de greu, unde',
    lead: 'Alege trei lucruri și vezi pe loc câte trasee se potrivesc.',
    time: 'Cât timp ai',
    level: 'Cât de greu',
    zone: 'Unde',
    times: { short: 'Sub 3 ore', medium: '3–6 ore', long: 'Peste 6 ore' },
    levels: { easy: 'Ușor', medium: 'Mediu', hard: 'Dificil' },
    anyZone: 'Oriunde',
    near: 'Aproape de mine',
    nearBusy: 'Se caută locația…',
    massifs: 'Un masiv',
    count: (n, capped) =>
      n === 0
        ? 'Niciun traseu nu se potrivește'
        : `${capped ? 'Peste ' : ''}${n.toLocaleString('ro-RO')} ${n === 1 ? 'traseu potrivit' : 'trasee potrivite'}`,
    loading: 'Se caută traseele…',
    error: 'Nu am putut încărca traseele. Încearcă din nou.',
    denied: 'Nu avem acces la locația ta. Alege un masiv sau „Oriunde”.',
    none: 'Schimbă o alegere ca să vezi trasee.',
    unknownNote:
      'Timpul și efortul sunt estimări calculate din lungime și urcare; traseele fără aceste date nu apar aici. Niciun traseu nu e declarat sigur.',
    showAll: 'Vezi toate traseele potrivite',
    pick: 'Alege masivul',
  },
  en: {
    title: 'How much time, how hard, where',
    lead: 'Pick three things and see right away how many trails fit.',
    time: 'How much time',
    level: 'How hard',
    zone: 'Where',
    times: { short: 'Under 3 hours', medium: '3–6 hours', long: 'Over 6 hours' },
    levels: { easy: 'Easy', medium: 'Moderate', hard: 'Hard' },
    anyZone: 'Anywhere',
    near: 'Near me',
    nearBusy: 'Finding your location…',
    massifs: 'A massif',
    count: (n, capped) =>
      n === 0
        ? 'No trail matches'
        : `${capped ? 'Over ' : ''}${n.toLocaleString('en-US')} matching ${n === 1 ? 'trail' : 'trails'}`,
    loading: 'Looking for trails…',
    error: 'Could not load the trails. Try again.',
    denied: 'We do not have access to your location. Pick a massif or "Anywhere".',
    none: 'Change a choice to see trails.',
    unknownNote:
      'Time and effort are estimates computed from length and ascent; trails without that data are not listed here. No trail is declared safe.',
    showAll: 'See all matching trails',
    pick: 'Choose the massif',
  },
};

/** The API stops counting here (`total_estimate`). */
const COUNT_CAP = 10_000;

const CHIP =
  'mt-press inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:text-base';
const ON = 'border-text bg-text text-surface';
const OFF = 'border-border bg-surface hover:bg-surface-muted';

type Result =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; total: number; trails: TrailSummary[] }
  | { kind: 'error' };

/**
 * The quick filter of the landing page (#1036): time, difficulty and area. The number of matching
 * trails and a few of them follow every choice; the button opens `/explore` with the same filters.
 * "Near me" asks for the location only on its click and never stores it.
 */
export function QuickFilter({ massifs }: { massifs: { id: string; name: string }[] }) {
  const locale = useLocale();
  const text = TEXT[locale === 'en' ? 'en' : 'ro'];
  const [choice, setChoice] = useState<QuickChoice>({
    time: null,
    level: null,
    zone: { kind: 'any' },
  });
  const [zoneMode, setZoneMode] = useState<'any' | 'near' | 'massif'>('any');
  const [locating, setLocating] = useState(false);
  const [denied, setDenied] = useState(false);
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  const query = quickParams(choice);
  query.set('locale', locale);
  const key = query.toString();
  const active = choice.time !== null || choice.level !== null || choice.zone.kind !== 'any';
  const waiting = zoneMode === 'massif' && choice.zone.kind === 'any';
  const seq = useRef(0);

  useEffect(() => {
    if (!active) {
      setResult({ kind: 'idle' });
      return;
    }
    const mine = ++seq.current;
    const controller = new AbortController();
    setResult({ kind: 'loading' });
    fetchTrailPage(
      key,
      null,
      AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    )
      .then((page) => {
        if (mine === seq.current)
          setResult({ kind: 'ok', total: page.total_estimate, trails: page.items.slice(0, SHOWN) });
      })
      .catch(() => {
        if (mine === seq.current && !controller.signal.aborted) setResult({ kind: 'error' });
      });
    return () => controller.abort();
  }, [key, active]);

  const pickNear = () => {
    setDenied(false);
    setZoneMode('near');
    if (!('geolocation' in navigator)) {
      setDenied(true);
      setZoneMode('any');
      setChoice((c) => ({ ...c, zone: { kind: 'any' } }));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // Two decimals (about 1 km); kept only in this state and in the link, never saved.
        const round = (v: number) => Math.round(v * 100) / 100;
        setLocating(false);
        setChoice((c) => ({
          ...c,
          zone: { kind: 'near', lon: round(coords.longitude), lat: round(coords.latitude) },
        }));
      },
      () => {
        setLocating(false);
        setDenied(true);
        setZoneMode('any');
        setChoice((c) => ({ ...c, zone: { kind: 'any' } }));
      },
      { enableHighAccuracy: false, timeout: TIMEOUT_MS, maximumAge: 600_000 },
    );
  };

  const exploreQuery = quickParams(choice);
  const exploreHref = exploreQuery.size > 0 ? `/explore?${exploreQuery.toString()}` : '/explore';

  const group = (label: string, id: string, children: React.ReactNode) => (
    <fieldset className="flex min-w-0 flex-col gap-2 border-0 p-0" aria-labelledby={id}>
      <legend id={id} className="mb-1 text-sm font-semibold text-text-muted">
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );

  let summary = text.none;
  if (!active) summary = text.lead;
  else if (waiting) summary = text.pick;
  else if (result.kind === 'loading' || locating) summary = locating ? text.nearBusy : text.loading;
  else if (result.kind === 'error') summary = text.error;
  else if (result.kind === 'ok') summary = text.count(result.total, result.total >= COUNT_CAP);

  return (
    <section aria-labelledby="landing-quick-title" className="flex flex-col gap-5">
      <h2 id="landing-quick-title" className="text-3xl font-bold tracking-[-0.02em]">
        {text.title}
      </h2>
      <div className="grid gap-5 md:grid-cols-3">
        {group(
          text.time,
          'quick-time',
          TIMES.map((time) => (
            <button
              key={time}
              type="button"
              aria-pressed={choice.time === time}
              onClick={() => setChoice((c) => ({ ...c, time: c.time === time ? null : time }))}
              className={`${CHIP} ${choice.time === time ? ON : OFF}`}
            >
              {text.times[time]}
            </button>
          )),
        )}
        {group(
          text.level,
          'quick-level',
          LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={choice.level === level}
              onClick={() => setChoice((c) => ({ ...c, level: c.level === level ? null : level }))}
              className={`${CHIP} ${choice.level === level ? ON : OFF}`}
            >
              {text.levels[level]}
            </button>
          )),
        )}
        {group(
          text.zone,
          'quick-zone',
          <>
            <button
              type="button"
              aria-pressed={zoneMode === 'any'}
              onClick={() => {
                setDenied(false);
                setZoneMode('any');
                setChoice((c) => ({ ...c, zone: { kind: 'any' } }));
              }}
              className={`${CHIP} ${zoneMode === 'any' ? ON : OFF}`}
            >
              {text.anyZone}
            </button>
            <button
              type="button"
              aria-pressed={zoneMode === 'near'}
              aria-busy={locating}
              disabled={locating}
              onClick={pickNear}
              className={`${CHIP} ${zoneMode === 'near' ? ON : OFF}`}
            >
              {locating ? text.nearBusy : text.near}
            </button>
            {massifs.length > 0 ? (
              <select
                aria-label={text.massifs}
                value={choice.zone.kind === 'massif' ? choice.zone.id : ''}
                onChange={(event) => {
                  const id = event.target.value;
                  setDenied(false);
                  if (id) {
                    setZoneMode('massif');
                    setChoice((c) => ({ ...c, zone: { kind: 'massif', id } }));
                  } else {
                    setZoneMode('any');
                    setChoice((c) => ({ ...c, zone: { kind: 'any' } }));
                  }
                }}
                className={`${CHIP} ${zoneMode === 'massif' ? ON : OFF} appearance-auto`}
              >
                <option value="">{text.massifs}</option>
                {massifs.map((massif) => (
                  <option key={massif.id} value={massif.id}>
                    {massif.name}
                  </option>
                ))}
              </select>
            ) : null}
          </>,
        )}
      </div>
      <p role="status" aria-live="polite" className="text-lg font-semibold">
        {summary}
      </p>
      {denied ? (
        <p role="status" className="text-sm text-text-muted">
          {text.denied}
        </p>
      ) : null}
      {result.kind === 'ok' && result.trails.length > 0 && active && !waiting ? (
        <ul className="flex list-none flex-wrap gap-4 p-0">
          {result.trails.map((trail) => (
            <LandingTrailCard key={trail.id} trail={trail} />
          ))}
        </ul>
      ) : null}
      <p className="max-w-3xl text-sm text-text-muted">{text.unknownNote}</p>
      <div>
        <Link
          href={exploreHref}
          className="inline-flex min-h-11 items-center rounded-full border border-text px-6 font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {text.showAll}
        </Link>
      </div>
    </section>
  );
}

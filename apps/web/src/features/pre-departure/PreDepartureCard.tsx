'use client';

import { Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { loadAnswers, type Experience } from '@/features/onboarding/answers';
import type { TrailDetail } from '@/features/trail-page/api';
import { API_URL } from '@/lib/api';
import { Link } from '@/i18n/navigation';

import { loadChecked, saveChecked } from './storage';

type Target =
  | { kind: 'anchor'; href: string }
  | { kind: 'route'; href: string }
  | { kind: 'heading'; namespace: 'daylight' }
  | null;

/**
 * The official source of every item, read on `verifiedOn` (YYYY-MM-DD). The Salvamont România
 * recommendations page covers all of them: the 24 h forecast, finding out about the trail, the
 * time the trail needs, telling someone the route, the map, a spare battery and the equipment.
 * Change the date only after reading the page again.
 */
export const SALVAMONT_RECOMMENDATIONS = {
  url: 'https://www.salvamontromania.ro/recomandari-turist-montan.php',
  name: 'Salvamont România – Recomandări pentru turistul montan',
  verifiedOn: '2026-12-14',
} as const;

type Source = { url: string; name: string; verifiedOn: string };

const ITEMS: { id: string; target: (trail: TrailDetail) => Target; source: Source }[] = [
  {
    id: 'level',
    target: () => ({ kind: 'route', href: '/start' }),
    source: SALVAMONT_RECOMMENDATIONS,
  },
  {
    id: 'forecast',
    target: () => ({ kind: 'anchor', href: '#trail-weather-title' }),
    source: SALVAMONT_RECOMMENDATIONS,
  },
  {
    id: 'alerts',
    target: () => null,
    source: SALVAMONT_RECOMMENDATIONS,
  },
  {
    id: 'daylight',
    target: () => ({ kind: 'heading', namespace: 'daylight' }),
    source: SALVAMONT_RECOMMENDATIONS,
  },
  {
    id: 'tripPlan',
    target: (trail) => ({
      kind: 'route',
      href: `/safety/trip-plans?trail=${encodeURIComponent(trail.id)}&trailName=${encodeURIComponent(trail.name.slice(0, 120))}`,
    }),
    source: SALVAMONT_RECOMMENDATIONS,
  },
  {
    id: 'offline',
    target: (trail) => ({ kind: 'route', href: `/trails/${trail.slug}/card` }),
    source: SALVAMONT_RECOMMENDATIONS,
  },
  {
    id: 'battery',
    target: () => null,
    source: SALVAMONT_RECOMMENDATIONS,
  },
  {
    id: 'gear',
    target: () => ({ kind: 'anchor', href: '#gear-title' }),
    source: SALVAMONT_RECOMMENDATIONS,
  },
];

const LINK_CLASS =
  'inline-flex min-h-11 items-center text-sm underline focus-visible:outline-2 focus-visible:outline-offset-2';

/** Scrolls to the section whose heading reads `text` (sections without a stable id). */
function goToHeading(text: string) {
  const heading = Array.from(document.querySelectorAll('h2')).find(
    (h) => h.textContent?.trim() === text,
  );
  if (!heading) return;
  heading.setAttribute('tabindex', '-1');
  heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
  heading.focus({ preventScroll: true });
}

function ItemLink({ target, label }: { target: Target; label: string }) {
  const tDaylight = useTranslations('daylight');
  if (!target) return null;
  if (target.kind === 'anchor')
    return (
      <a href={target.href} className={LINK_CLASS}>
        {label}
      </a>
    );
  if (target.kind === 'route')
    return (
      <Link href={target.href} className={LINK_CLASS}>
        {label}
      </Link>
    );
  return (
    <button type="button" className={LINK_CLASS} onClick={() => goToHeading(tDaylight('title'))}>
      {label}
    </button>
  );
}

/** A short checklist before leaving. It helps not to forget; it never blocks anything. */
export function PreDepartureCard({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('pre-departure');
  const format = useFormatter();
  const titleId = useId();
  const progressId = useId();
  const tExperience = useTranslations('onboarding.experience');
  const tEffort = useTranslations('explore.card');
  const [checked, setChecked] = useState<string[]>([]);
  const [experience, setExperience] = useState<Experience | null>(null);

  useEffect(() => {
    setChecked(loadChecked(trail.slug));
    // The level the person declared in /start, kept only in this browser; none means unknown.
    setExperience(loadAnswers().experience);
  }, [trail.slug]);

  const effort = trail.effort !== null && trail.effort >= 1 && trail.effort <= 4 ? trail.effort : null;
  // Facts side by side, no verdict: the person decides whether the trail fits.
  const levelNote = t('levelNote', {
    level: experience ? tExperience(experience) : t('unknown'),
    effort: effort ? tEffort(`effortValue.${effort}`) : t('unknown'),
  });

  const toggle = (id: string, on: boolean) => {
    const next = on ? [...checked.filter((c) => c !== id), id] : checked.filter((c) => c !== id);
    setChecked(next);
    saveChecked(trail.slug, next);
  };

  const done = ITEMS.filter((item) => checked.includes(item.id)).length;

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="text-xl font-semibold">
          {t('title')}
        </h2>
        <p id={progressId} className="text-sm font-medium" aria-live="polite">
          {t('progress', { done, total: ITEMS.length })}
        </p>
      </div>
      <ul className="flex flex-col gap-1" aria-describedby={progressId}>
        {ITEMS.map((item) => {
          const inputId = `${titleId}-${item.id}`;
          const isChecked = checked.includes(item.id);
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3">
              <label htmlFor={inputId} className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
                <input
                  id={inputId}
                  type="checkbox"
                  className="h-5 w-5 shrink-0"
                  checked={isChecked}
                  onChange={(e) => toggle(item.id, e.target.checked)}
                />
                <span className={isChecked ? 'line-through' : undefined}>{t(`items.${item.id}`)}</span>
              </label>
              {/* Only the items with a target have a link text. */}
              {item.target(trail) ? (
                <ItemLink target={item.target(trail)} label={t(`links.${item.id}`)} />
              ) : null}
              {item.id === 'offline' ? (
                <a
                  href={`${API_URL}/api/v1/trails/${encodeURIComponent(trail.slug)}/gpx`}
                  className={LINK_CLASS}
                >
                  {t('links.gpx')}
                </a>
              ) : null}
              {item.id === 'level' ? (
                <p className="w-full pl-8 text-sm text-text-muted">{levelNote}</p>
              ) : null}
              <p className="w-full pb-1 pl-8 text-xs text-text-muted">
                <a
                  href={item.source.url}
                  rel="noopener noreferrer"
                  target="_blank"
                  className="underline"
                  title={item.source.name}
                >
                  {t('source')}
                </a>
                {' · '}
                {t('verifiedOn', {
                  date: format.dateTime(new Date(`${item.source.verifiedOn}T12:00:00`), {
                    dateStyle: 'long',
                  }),
                })}
              </p>
            </li>
          );
        })}
      </ul>
      <Callout variant="warning" title={t('warning.title')}>
        {t('warning.text', { source: SALVAMONT_RECOMMENDATIONS.name })}
      </Callout>
      <p className="text-sm text-text-muted">{t('disclaimer')}</p>
    </section>
  );
}

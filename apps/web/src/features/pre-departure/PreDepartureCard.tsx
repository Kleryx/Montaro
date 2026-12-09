'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { Link } from '@/i18n/navigation';

import { loadChecked, saveChecked } from './storage';

type Target =
  | { kind: 'anchor'; href: string }
  | { kind: 'route'; href: string }
  | { kind: 'heading'; namespace: 'daylight' }
  | null;

const ITEMS: { id: string; target: (slug: string) => Target }[] = [
  { id: 'forecast', target: () => ({ kind: 'anchor', href: '#trail-weather-title' }) },
  { id: 'alerts', target: () => null },
  { id: 'daylight', target: () => ({ kind: 'heading', namespace: 'daylight' }) },
  { id: 'tripPlan', target: () => ({ kind: 'route', href: '/safety/trip-plans' }) },
  { id: 'offline', target: (slug) => ({ kind: 'route', href: `/trails/${slug}/card` }) },
  { id: 'battery', target: () => null },
  { id: 'gear', target: () => ({ kind: 'anchor', href: '#gear-title' }) },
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
  const titleId = useId();
  const progressId = useId();
  const [checked, setChecked] = useState<string[]>([]);

  useEffect(() => {
    setChecked(loadChecked(trail.slug));
  }, [trail.slug]);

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
              {item.target(trail.slug) ? (
                <ItemLink target={item.target(trail.slug)} label={t(`links.${item.id}`)} />
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-text-muted">{t('disclaimer')}</p>
    </section>
  );
}

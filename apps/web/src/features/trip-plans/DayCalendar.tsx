'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { ymd } from './form';

/**
 * A big month calendar: the day is chosen by pressing its number. Days outside `min`..`max`
 * (both `YYYY-MM-DD`) cannot be chosen.
 */
export function DayCalendar({
  value,
  onChange,
  min,
  max,
  label,
}: {
  value: string;
  onChange: (day: string) => void;
  min?: string | undefined;
  max?: string | undefined;
  label: string;
}) {
  const t = useTranslations('trip-plans');
  const locale = useLocale();
  const today = ymd(new Date());
  const seed = value || min || today;
  const [month, setMonth] = useState(() => {
    const [y, m] = seed.split('-').map(Number);
    return { year: y ?? new Date().getFullYear(), month: (m ?? 1) - 1 };
  });

  const first = new Date(month.year, month.month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const count = new Date(month.year, month.month + 1, 0).getDate();
  const title = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(first);
  // 2024-01-01 was a Monday.
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(2024, 0, 1 + i)),
  );
  const cells: (string | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: count }, (_, i) => ymd(new Date(month.year, month.month, i + 1))),
  ];
  const shift = (delta: number) => {
    const next = new Date(month.year, month.month + delta, 1);
    setMonth({ year: next.getFullYear(), month: next.getMonth() });
  };
  const navButton =
    'min-h-11 min-w-11 rounded-md border border-border bg-surface text-lg font-semibold';

  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={navButton} aria-label={t('calendar.previous')} onClick={() => shift(-1)}>
          ‹
        </button>
        <p className="text-base font-semibold capitalize" aria-live="polite">
          {title}
        </p>
        <button type="button" className={navButton} aria-label={t('calendar.next')} onClick={() => shift(1)}>
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-text-muted" aria-hidden="true">
        {weekdays.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, index) => {
          if (!day) return <span key={`blank-${index}`} />;
          const disabled = (min !== undefined && day < min) || (max !== undefined && day > max);
          const selected = day === value;
          return (
            <button
              key={day}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              aria-label={new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(
                new Date(`${day}T12:00:00`),
              )}
              onClick={() => onChange(day)}
              className={`aspect-square min-h-11 rounded-lg border text-base font-semibold disabled:opacity-30 ${
                selected
                  ? 'border-brand bg-brand text-white'
                  : day === today
                    ? 'border-brand bg-surface'
                    : 'border-border bg-surface'
              }`}
            >
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

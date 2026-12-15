'use client';

import { useTranslations } from 'next-intl';

/** Quick time choices; typing a time by hand stays possible in the field under the chips. */
export function TimeChips({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: readonly string[];
  onChange: (time: string) => void;
  label: string;
}) {
  const t = useTranslations('trip-plans');
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-2">
        {options.map((time) => (
          <li key={time}>
            <button
              type="button"
              aria-pressed={value === time}
              onClick={() => onChange(time)}
              className={`min-h-11 min-w-16 rounded-lg border px-3 text-base font-semibold ${
                value === time ? 'border-brand bg-brand text-white' : 'border-border bg-surface'
              }`}
            >
              {time}
            </button>
          </li>
        ))}
      </ul>
      <label className="flex items-center gap-2 text-sm text-text-muted">
        {t('form.otherTime')}
        <input
          type="time"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-11 rounded-md border border-border bg-surface px-2 text-text"
        />
      </label>
    </div>
  );
}

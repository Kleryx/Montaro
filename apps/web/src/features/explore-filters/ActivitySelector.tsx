'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import {
  ACTIVITY_TYPES,
  ActivityIcon,
  type ActivityType,
  INCOMPLETE_DATA_ACTIVITIES,
} from '../activity-types';

/** Picks the activity of the Explore page: all seven types, each with icon and text. */
export function ActivitySelector({
  value,
  onChange,
}: {
  value: ActivityType;
  onChange: (value: ActivityType) => void;
}) {
  const t = useTranslations('activity-types');
  const noteId = useId();
  const showNote = INCOMPLETE_DATA_ACTIVITIES.includes(value);

  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="radiogroup"
        aria-label={t('selectorLabel')}
        aria-describedby={showNote ? noteId : undefined}
        className="flex flex-wrap gap-1.5"
      >
        {ACTIVITY_TYPES.map((type) => {
          const selected = type === value;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={selected}
              data-activity={type}
              onClick={() => onChange(type)}
              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                selected
                  ? 'border-brand bg-brand font-semibold text-on-brand'
                  : 'border-border-strong bg-surface text-text hover:bg-surface-muted'
              }`}
            >
              <ActivityIcon type={type} size={16} />
              <span className="leading-tight whitespace-nowrap">{t(type)}</span>
            </button>
          );
        })}
      </div>
      {showNote ? (
        <p id={noteId} className="text-sm text-text-muted">
          {t('incompleteNote')}
        </p>
      ) : null}
    </div>
  );
}

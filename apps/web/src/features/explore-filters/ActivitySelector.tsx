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
    <div className="flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-label={t('selectorLabel')}
        aria-describedby={showNote ? noteId : undefined}
        className="flex flex-wrap gap-2"
      >
        <span className="w-full text-sm font-medium text-text" aria-hidden="true">
          {t('selectorLabel')}
        </span>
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
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                selected
                  ? 'border-brand bg-brand font-semibold text-on-brand'
                  : 'border-border-strong bg-surface text-text hover:bg-surface-muted'
              }`}
            >
              <ActivityIcon type={type} />
              {t(type)}
              {selected ? <span aria-hidden="true">✓</span> : null}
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

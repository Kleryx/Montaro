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
        className="grid grid-cols-2 gap-1.5"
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
              className={`inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                selected
                  ? 'border-brand bg-brand font-semibold text-on-brand'
                  : 'border-border-strong bg-surface text-text hover:bg-surface-muted'
              }`}
            >
              <ActivityIcon type={type} />
              <span className="min-w-0 flex-1 leading-tight">{t(type)}</span>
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

'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { ActivityIcon } from '@/features/activity-types/ActivityIcon';
import { ACTIVITY_TYPES, type ActivityType } from '@/features/activity-types/activities';

import { usePlannerStore } from './store';
import { ACTIVITIES, type Activity, UNTIMED_ACTIVITIES } from './types';

/** The activities only the planner has; the others use the icons of the trails. */
const EXTRA_ICONS: Partial<Record<Activity, ReactNode>> = {
  trekking: (
    <>
      <path d="M8 9a4 4 0 0 1 8 0v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z" />
      <path d="M10 5V4h4v1M8 14h8M11 14v2h2v-2M5 12v6M19 12v6" />
    </>
  ),
  nordic_walking: (
    <>
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="m9 20 3-6-1-5 3 3 3 0M12 14l3 6M11 9l-3 2M17 10l2 10M8 11 4 20" />
    </>
  ),
  photography: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
};

function isActivityType(value: Activity): value is Activity & ActivityType {
  return (ACTIVITY_TYPES as readonly string[]).includes(value);
}

function Icon({ activity }: { activity: Activity }) {
  if (isActivityType(activity)) return <ActivityIcon type={activity} size={24} />;
  return (
    <svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {EXTRA_ICONS[activity]}
    </svg>
  );
}

/** What the user does on the trip (#1424): one card with an icon per activity. */
export function ActivityPicker() {
  const t = useTranslations('planner');
  const activity = usePlannerStore((state) => state.activity);
  const setActivity = usePlannerStore((state) => state.setActivity);

  return (
    <fieldset className="space-y-2">
      <legend className="text-lg font-semibold">{t('activity.label')}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
        {ACTIVITIES.map((value) => (
          <label
            key={value}
            className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border-2 border-border bg-surface px-3 py-2 text-sm font-medium transition-colors duration-150 hover:border-brand has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-current motion-reduce:transition-none"
          >
            <input
              type="radio"
              name="planner-activity"
              value={value}
              checked={activity === value}
              onChange={() => setActivity(value)}
              className="sr-only"
            />
            <span className="shrink-0">
              <Icon activity={value} />
            </span>
            <span className="min-w-0">{t(`activity.${value}`)}</span>
          </label>
        ))}
      </div>
      {UNTIMED_ACTIVITIES.has(activity) ? (
        <p role="note" className="text-sm text-text-muted">
          {t('activity.untimed')}
        </p>
      ) : null}
    </fieldset>
  );
}

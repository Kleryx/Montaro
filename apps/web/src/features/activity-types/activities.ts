import { loadMessages } from '@/i18n/messages';
import type { Locale } from '@/i18n/routing';

export const ACTIVITY_TYPES = [
  'hiking',
  'mtb',
  'bicycle',
  'running',
  'ski_touring',
  'snowshoe',
  'via_ferrata',
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** Winter activities and via ferrata: OSM data is often incomplete, so the UI says so. */
export const INCOMPLETE_DATA_ACTIVITIES: readonly ActivityType[] = [
  'ski_touring',
  'snowshoe',
  'via_ferrata',
];

/** The name of an activity in `locale`, from the `activity-types` namespace. */
export function activityLabel(type: ActivityType, locale: Locale): string {
  const ns = loadMessages(locale)['activity-types'] as Record<string, string>;
  return ns[type] ?? type;
}

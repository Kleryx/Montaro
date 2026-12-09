export const ACTIVITY_TYPES = [
  'hiking',
  'mtb',
  'bicycle',
  'running',
  'ski_touring',
  'snowshoe',
  'via_ferrata',
  'other',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const VISIBILITIES = ['private', 'link', 'public'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const DEFAULT_TYPE: ActivityType = 'hiking';
/** Private by default: nothing is visible to others without an explicit choice. */
export const DEFAULT_VISIBILITY: Visibility = 'private';

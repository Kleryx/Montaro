export const CONDITIONS = [
  'good',
  'snow',
  'ice',
  'mud',
  'fallen_trees',
  'damaged_marking',
  'water_source_dry',
  'water_source_ok',
  'high_water',
  'rockfall',
  'closed',
] as const;
export type Condition = (typeof CONDITIONS)[number];

export const MAX_CONDITIONS = 6;
export const MAX_REVIEW_TEXT = 2000;
export const MAX_REPORT_TEXT = 1000;
export const MAX_REPORT_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const MAX_CAPTION = 300;
export const REPORT_WINDOW_DAYS = 30;

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

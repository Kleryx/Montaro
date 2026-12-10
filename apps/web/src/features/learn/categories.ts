// Kept apart from `content.ts`, which reads the guide files with `node:fs`: the client index needs
// the categories without pulling the file system into the browser bundle.
export const GUIDE_CATEGORIES = ['basics', 'planning', 'gear', 'safety', 'nature'] as const;
export type GuideCategory = (typeof GUIDE_CATEGORIES)[number];

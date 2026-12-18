import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** Languages a guide may list (the `guides` module, #188). */
export const GUIDE_LANGUAGES = ['ro', 'en', 'hu', 'de', 'fr', 'it', 'es', 'uk', 'ru', 'sr'] as const;

const areaSchema = z.object({ id: z.string(), name: z.string() });
export type GuideArea = z.infer<typeof areaSchema>;

export const guideSummarySchema = z.object({
  user_id: z.string(),
  display_name: z.string(),
  languages: z.array(z.string()),
  areas: z.array(areaSchema),
});
export type GuideSummary = z.infer<typeof guideSummarySchema>;

export const guideProfileSchema = guideSummarySchema.extend({
  bio: z.string().nullable(),
  certifications_text: z.string(),
  contact_url: z.string().nullable(),
  public: z.boolean(),
  updated_at: z.string(),
});
export type GuideProfile = z.infer<typeof guideProfileSchema>;

const pageSchema = z.object({
  items: z.array(guideSummarySchema),
  next_cursor: z.string().nullable(),
});

export const PAGE_LIMIT = 100;
/** Guides are few; past this many pages the list says it is incomplete. */
export const MAX_PAGES = 20;

export interface GuideList {
  items: GuideSummary[];
  truncated: boolean;
}

export const guidesKey = (areaId: string | null) => ['guides', 'list', areaId] as const;
export const guideKey = (id: string) => ['guides', 'detail', id] as const;

/** The public guides, optionally only those working in `areaId`. */
export async function fetchGuides(areaId: string | null, signal?: AbortSignal): Promise<GuideList> {
  const items: GuideSummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
    if (areaId) params.set('area_id', areaId);
    if (cursor) params.set('cursor', cursor);
    const data = await apiFetch(`/api/v1/guides?${params}`, { schema: pageSchema, signal });
    items.push(...data.items);
    cursor = data.next_cursor;
    if (!cursor) return { items, truncated: false };
  }
  return { items, truncated: true };
}

export async function fetchGuide(id: string, signal?: AbortSignal): Promise<GuideProfile> {
  return apiFetch(`/api/v1/guides/${encodeURIComponent(id)}`, {
    schema: guideProfileSchema,
    signal,
  });
}

/** Every area at least one guide works in, by name: the options of the area filter. */
export function areasOf(guides: GuideSummary[]): GuideArea[] {
  const byId = new Map<string, GuideArea>();
  for (const guide of guides) for (const area of guide.areas) byId.set(area.id, area);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'ro'));
}

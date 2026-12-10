import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export const GUIDE_SLUGS = [
  'marcaje',
  'glosar',
  'primul-traseu',
  'pregatirea-turei',
  'echipament-pe-anotimpuri',
  'orientare-de-baza',
  'vremea-la-munte',
  'ursi-si-caini',
  'apa-la-munte',
  'cabane-si-refugii',
  'leave-no-trace',
  'drumetii-cu-copii',
  'urgente-si-112',
] as const;
export type GuideSlug = (typeof GUIDE_SLUGS)[number];
export type GuideLang = 'ro' | 'en';
export const GUIDE_CATEGORIES = ['basics', 'planning', 'gear', 'safety', 'nature'] as const;
export type GuideCategory = (typeof GUIDE_CATEGORIES)[number];

export function isGuideSlug(value: string): value is GuideSlug {
  return (GUIDE_SLUGS as readonly string[]).includes(value);
}

const HeaderSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  lang: z.enum(['ro', 'en']),
  category: z.enum(GUIDE_CATEGORIES),
  reviewed_by: z.string().min(1).nullable(),
  reviewed_at: z
    .union([z.string(), z.date()])
    .nullable()
    .transform((value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value)),
  /** When somebody last checked the sources; null until a person has done it. */
  sources_checked_at: z
    .union([z.string(), z.date()])
    .nullable()
    .transform((value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value)),
  sources: z.array(z.object({ title: z.string().min(1), url: z.url() })).min(1),
});

export interface GuideSource {
  title: string;
  url: string;
}

export interface Guide {
  slug: GuideSlug;
  lang: GuideLang;
  title: string;
  description: string;
  category: GuideCategory;
  /** Date the sources were last checked by a person; null while unknown. */
  sourcesCheckedAt: string | null;
  /** Null while nobody has reviewed the guide yet; the page then shows the "in review" band. */
  reviewedBy: string | null;
  reviewedAt: string | null;
  sources: GuideSource[];
  body: string;
}

/** Parses a guide file: a YAML header between `---` lines, then the Markdown body. */
export function parseGuide(source: string, slug: GuideSlug): Guide {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!match) throw new Error(`Guide "${slug}" has no YAML header.`);
  const header = HeaderSchema.parse(parseYaml(match[1] ?? ''));
  return {
    slug,
    lang: header.lang,
    title: header.title,
    description: header.description,
    category: header.category,
    sourcesCheckedAt: header.sources_checked_at,
    reviewedBy: header.reviewed_by,
    reviewedAt: header.reviewed_at,
    sources: header.sources,
    body: (match[2] ?? '').trim(),
  };
}

/** `content/ghiduri` of the repository; read while the static pages are built, not at runtime. */
export function guidesDir(): string {
  return process.env.MONTARO_GUIDES_DIR ?? path.resolve(process.cwd(), '../../content/ghiduri');
}

export function loadGuide(slug: GuideSlug, locale: string, dir = guidesDir()): Guide {
  const lang: GuideLang = locale === 'en' ? 'en' : 'ro';
  const guide = parseGuide(readFileSync(path.join(dir, `${slug}.${lang}.md`), 'utf-8'), slug);
  if (guide.lang !== lang)
    throw new Error(`Guide "${slug}" (${lang}) declares lang ${guide.lang}.`);
  return guide;
}

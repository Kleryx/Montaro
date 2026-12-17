import { GUIDE_FILES } from './files';

/**
 * A small reader for the guides in `content/ghiduri` (#1483): the YAML front matter the web reads
 * and the few markdown blocks the guides use (titles, paragraphs, lists, `::marking`).
 */

export interface GuideSource {
  title: string;
  url: string;
}

export interface GuideMeta {
  slug: string;
  title: string;
  description: string;
  category: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  sources: GuideSource[];
}

export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'marking'; color: string; shape: string };

export interface Guide extends GuideMeta {
  blocks: Block[];
}

export const GUIDE_CATEGORIES = ['basics', 'planning', 'gear', 'safety', 'nature'] as const;

function unquote(value: string): string {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  return v;
}

function nullable(value: string | undefined): string | null {
  if (value === undefined) return null;
  const v = unquote(value);
  return v === '' || v === 'null' || v === '~' ? null : v;
}

function frontMatter(text: string): { fields: Record<string, string>; sources: GuideSource[]; body: string } {
  const fields: Record<string, string> = {};
  const sources: GuideSource[] = [];
  if (!text.startsWith('---')) return { fields, sources, body: text };
  const end = text.indexOf('\n---', 3);
  if (end < 0) return { fields, sources, body: text };
  const head = text.slice(3, end).split('\n');
  let current: Partial<GuideSource> | null = null;
  for (const line of head) {
    const item = /^\s*-\s+title:\s*(.*)$/.exec(line);
    const url = /^\s+url:\s*(.*)$/.exec(line);
    const field = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (item) {
      if (current?.title && current.url) sources.push(current as GuideSource);
      current = { title: unquote(item[1] ?? '') };
    } else if (url && current) {
      current.url = unquote(url[1] ?? '');
    } else if (field) {
      fields[field[1] ?? ''] = field[2] ?? '';
    }
  }
  if (current?.title && current.url) sources.push(current as GuideSource);
  return { fields, sources, body: text.slice(end + 4) };
}

function blocks(body: string): Block[] {
  const out: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (paragraph.length > 0) out.push({ kind: 'paragraph', text: paragraph.join(' ') });
    if (list) out.push({ kind: 'list', ...list });
    paragraph = [];
    list = null;
  };
  for (const raw of body.split('\n')) {
    const line = raw.trimEnd();
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+\.\s+(.*)$/.exec(line);
    const marking = /^::marking\s+(\S+)\s+(\S+)/.exec(line);
    if (line.trim() === '') {
      flush();
    } else if (heading) {
      flush();
      out.push({ kind: 'heading', text: heading[1] ?? '' });
    } else if (marking) {
      flush();
      out.push({ kind: 'marking', color: marking[1] ?? 'unknown', shape: marking[2] ?? 'unknown' });
    } else if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (paragraph.length > 0) {
        out.push({ kind: 'paragraph', text: paragraph.join(' ') });
        paragraph = [];
      }
      if (!list || list.ordered !== ordered) {
        if (list) out.push({ kind: 'list', ...list });
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)?.[1] ?? '');
    } else if (list && /^\s{2,}/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      if (list) {
        out.push({ kind: 'list', ...list });
        list = null;
      }
      paragraph.push(line.trim());
    }
  }
  flush();
  return out;
}

export function readGuide(slug: string, locale: string): Guide | null {
  const files = GUIDE_FILES[slug];
  if (!files) return null;
  const text = locale === 'en' ? files.en : files.ro;
  const { fields, sources, body } = frontMatter(text);
  return {
    slug,
    title: nullable(fields.title) ?? slug,
    description: nullable(fields.description) ?? '',
    category: nullable(fields.category) ?? 'basics',
    reviewedBy: nullable(fields.reviewed_by),
    reviewedAt: nullable(fields.reviewed_at),
    sources,
    blocks: blocks(body),
  };
}

export function allGuides(locale: string): Guide[] {
  return Object.keys(GUIDE_FILES)
    .map((slug) => readGuide(slug, locale))
    .filter((guide): guide is Guide => guide !== null);
}

/** Inline pieces of a line: plain text, **bold** and [links](url). */
export type Inline = { kind: 'text' | 'bold'; text: string } | { kind: 'link'; text: string; url: string };

export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) out.push({ kind: 'text', text: text.slice(last, match.index) });
    if (match[1] !== undefined) out.push({ kind: 'bold', text: match[1] });
    else out.push({ kind: 'link', text: match[2] ?? '', url: match[3] ?? '' });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}

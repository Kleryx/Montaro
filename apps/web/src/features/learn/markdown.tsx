import { type Marking, type MarkingColor, type MarkingShape, markingLabel } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { Fragment, type ReactNode } from 'react';

import { renderMarkdown } from '@/features/legal/markdown';

import type { GuideLang } from './content';

const SHAPES: readonly MarkingShape[] = ['stripe', 'cross', 'triangle', 'dot'];
const COLORS: readonly MarkingColor[] = ['red', 'blue', 'yellow'];
const DIRECTIVE = /^::marking\s+(\w+)\s+(\w+)\s*$/;

function parseDirective(block: string): Marking | null {
  const match = DIRECTIVE.exec(block.trim());
  if (!match) return null;
  const color = match[1] as MarkingColor;
  const shape = match[2] as MarkingShape;
  if (!COLORS.includes(color) || !SHAPES.includes(shape)) {
    throw new Error(`Unknown marking directive: ${block.trim()}`);
  }
  return { shape, color };
}

/** In-site links get the language prefix (`/en/...`); Romanian is the default and has none. */
export function localizeLinks(body: string, lang: GuideLang): string {
  return lang === 'en' ? body.replace(/\]\(\/(?!en\/|\/)/g, '](/en/') : body;
}

/**
 * Renders a guide body: the legal Markdown subset plus a `::marking <color> <shape>` line,
 * which becomes a `MarkingBadge` with its text label (colour is never the only signal).
 */
export function renderGuide(body: string, lang: GuideLang): ReactNode[] {
  const out: ReactNode[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.length === 0) return;
    out.push(<Fragment key={`t${out.length}`}>{renderMarkdown(text.join('\n\n'))}</Fragment>);
    text = [];
  };
  for (const block of localizeLinks(body, lang).split(/\r?\n\s*\r?\n/)) {
    const marking = parseDirective(block);
    if (!marking) {
      text.push(block);
      continue;
    }
    flush();
    out.push(
      <div key={`m${out.length}`} className="mt-4">
        <MarkingBadge marking={marking} label={markingLabel(marking, lang)} />
      </div>,
    );
  }
  flush();
  return out;
}

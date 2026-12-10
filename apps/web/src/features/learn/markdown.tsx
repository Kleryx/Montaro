import { type Marking, type MarkingColor, type MarkingShape, markingLabel } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { Fragment, type ReactNode } from 'react';

import { renderMarkdown } from '@/features/legal/markdown';

import type { GuideLang } from './content';

const SHAPES: readonly MarkingShape[] = ['stripe', 'cross', 'triangle', 'dot'];
const COLORS: readonly MarkingColor[] = ['red', 'blue', 'yellow'];
const DIRECTIVE = /^::marking\s+(\w+)\s+(\w+)\s*$/;
/** A glossary line: `- **term** — translation. Explanation.` */
const GLOSSARY_LINE = /^\s*[-*]\s+\*\*([^*]+)\*\*\s+—\s+([^.]+?)\.\s+(.+)$/;
/** A trailing `(…)` holds another name for the same thing, not a missing icon. */
const ALTERNATIVE = /^(.*?)\s*\(([^)]+)\)\s*$/;
/** Glossary terms that are marking shapes get the painted symbol next to them. */
const MARKING_TERMS: Record<string, MarkingShape> = {
  bandă: 'stripe',
  cruce: 'cross',
  triunghi: 'triangle',
  punct: 'dot',
};

/** Texts of the glossary layout, from the `learn` namespace (translated by the caller). */
export interface GlossaryLabels {
  /** Introduces another name of the same term, e.g. "sau" / "also". */
  also: string;
  /** Names the translation, e.g. "în engleză" / "in English". */
  translation: string;
}

interface GlossaryEntry {
  term: string;
  termAlternative: string | null;
  translation: string;
  translationAlternative: string | null;
  explanation: string;
}

function splitAlternative(text: string): [string, string | null] {
  const match = ALTERNATIVE.exec(text.trim());
  return match && match[1] ? [match[1], match[2] ?? null] : [text.trim(), null];
}

function parseGlossary(block: string): GlossaryEntry[] | null {
  const lines = block.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) return null;
  const entries: GlossaryEntry[] = [];
  for (const line of lines) {
    const match = GLOSSARY_LINE.exec(line);
    if (!match) return null;
    const [term, termAlternative] = splitAlternative(match[1] ?? '');
    const [translation, translationAlternative] = splitAlternative(match[2] ?? '');
    entries.push({
      term,
      termAlternative,
      translation,
      translationAlternative,
      explanation: (match[3] ?? '').trim(),
    });
  }
  return entries;
}

/**
 * The glossary as a definition list: the Romanian term, then its English name with a clear
 * label. Another name in parentheses gets the "also" label instead of staying as raw `(…)`.
 */
function Glossary({
  entries,
  lang,
  labels,
}: {
  entries: GlossaryEntry[];
  lang: GuideLang;
  labels: GlossaryLabels;
}) {
  return (
    <dl className="mt-3 flex flex-col gap-3">
      {entries.map((entry) => {
        const shape = MARKING_TERMS[entry.term.toLocaleLowerCase('ro')];
        const marking: Marking | null = shape ? { shape, color: 'red' } : null;
        return (
          <div key={entry.term} className="flex flex-col gap-0.5">
            <dt className="flex flex-wrap items-center gap-x-2 font-semibold">
              {marking ? (
                <span aria-hidden="true" className="inline-flex">
                  <MarkingBadge
                    marking={marking}
                    label={markingLabel(marking, lang)}
                    size="sm"
                    showLabel={false}
                  />
                </span>
              ) : null}
              <span lang="ro">{entry.term}</span>
              {entry.termAlternative ? (
                <span className="text-sm font-normal text-text-muted">
                  {labels.also} <span lang="ro">{entry.termAlternative}</span>
                </span>
              ) : null}
            </dt>
            <dd>
              <span className="text-sm text-text-muted">{labels.translation}: </span>
              <span lang="en" className="font-medium">
                {entry.translation}
              </span>
              {entry.translationAlternative ? (
                <span className="text-sm text-text-muted">
                  {' · '}
                  {labels.also} <span lang="en">{entry.translationAlternative}</span>
                </span>
              ) : null}
            </dd>
            <dd>{entry.explanation}</dd>
          </div>
        );
      })}
    </dl>
  );
}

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
 * which becomes a `MarkingBadge` with its text label (colour is never the only signal). With
 * `glossary` labels, a list of `**term** — translation. Explanation.` lines becomes a glossary.
 */
export function renderGuide(
  body: string,
  lang: GuideLang,
  glossary?: GlossaryLabels,
): ReactNode[] {
  const out: ReactNode[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.length === 0) return;
    out.push(<Fragment key={`t${out.length}`}>{renderMarkdown(text.join('\n\n'))}</Fragment>);
    text = [];
  };
  for (const block of localizeLinks(body, lang).split(/\r?\n\s*\r?\n/)) {
    const entries = glossary ? parseGlossary(block) : null;
    if (entries && glossary) {
      flush();
      out.push(<Glossary key={`g${out.length}`} entries={entries} lang={lang} labels={glossary} />);
      continue;
    }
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

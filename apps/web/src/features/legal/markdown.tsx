import type { ReactNode } from 'react';

/** Only http(s), mailto and in-site paths become links; anything else stays plain text. */
export function isSafeHref(href: string): boolean {
  return /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href);
}

const INLINE = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    const key = `${keyPrefix}-${index++}`;
    if (match[1]) nodes.push(<strong key={key}>{match[1]}</strong>);
    else if (match[2]) nodes.push(<em key={key}>{match[2]}</em>);
    else if (match[3] && match[4]) {
      nodes.push(
        isSafeHref(match[4]) ? (
          <a key={key} href={match[4]} className="underline">
            {match[3]}
          </a>
        ) : (
          match[3]
        ),
      );
    }
    last = start + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/**
 * Renders the small Markdown subset used by the legal documents: `##`/`###` headings,
 * paragraphs, `-` lists, bold, italic and links. Raw HTML is never interpreted.
 */
export function renderMarkdown(body: string): ReactNode[] {
  const blocks = body.split(/\r?\n\s*\r?\n/);
  return blocks.flatMap((block, i): ReactNode[] => {
    const lines = block.split(/\r?\n/).filter((line) => line.trim() !== '');
    if (lines.length === 0) return [];
    const key = `b${i}`;
    const heading = /^(#{2,3})\s+(.*)$/.exec(lines[0] ?? '');
    if (heading && lines.length === 1) {
      const text = inline(heading[2] ?? '', key);
      return [
        heading[1] === '##' ? (
          <h2 key={key} className="mt-8 text-xl font-semibold">
            {text}
          </h2>
        ) : (
          <h3 key={key} className="mt-6 text-lg font-semibold">
            {text}
          </h3>
        ),
      ];
    }
    if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
      return [
        <ul key={key} className="list-disc space-y-1 pl-6">
          {lines.map((line, j) => (
            <li key={j}>{inline(line.replace(/^\s*[-*]\s+/, ''), `${key}-${j}`)}</li>
          ))}
        </ul>,
      ];
    }
    return [
      <p key={key} className="mt-3">
        {inline(lines.join(' '), key)}
      </p>,
    ];
  });
}

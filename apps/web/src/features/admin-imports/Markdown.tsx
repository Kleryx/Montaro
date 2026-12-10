import type { ReactNode } from 'react';

/**
 * Renders the subset of Markdown the import report uses (headings, paragraphs, lists, tables,
 * bold, inline code and http(s) links) as React elements: no raw HTML is ever injected.
 * Headings start at `<h3>`, under the page's `<h1>` and the report's `<h2>`.
 */

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string, key: string): ReactNode[] {
  return text
    .split(INLINE)
    .filter((part) => part !== '')
    .map((part, i) => {
      const k = `${key}-${i}`;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={k}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return <code key={k}>{part.slice(1, -1)}</code>;
      }
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
      if (link) {
        const [, label = '', href = ''] = link;
        if (/^https?:\/\//i.test(href)) {
          return (
            <a
              key={k}
              href={href}
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              {label}
            </a>
          );
        }
        return label;
      }
      return part;
    });
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());

const isTableSeparator = (line: string) =>
  /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);

const HEADINGS = ['h3', 'h4', 'h5', 'h6', 'h6', 'h6'] as const;
const HEADING_CLASS = 'mt-4 font-semibold';

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const key = `b${i}`;
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const Tag = HEADINGS[(heading[1] ?? '#').length - 1] ?? 'h6';
      blocks.push(
        <Tag key={key} className={HEADING_CLASS}>
          {inline(heading[2] ?? '', key)}
        </Tag>,
      );
      i += 1;
      continue;
    }
    if (line.trim().startsWith('|') && isTableSeparator(lines[i + 1] ?? '')) {
      const header = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        rows.push(cells(lines[i] ?? ''));
        i += 1;
      }
      blocks.push(
        <div key={key} className="mt-3 overflow-x-auto rounded-control border border-border">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {header.map((cell, c) => (
                  <th key={c} scope="col" className="border-b border-border bg-surface-muted px-3 py-2 text-left text-xs font-semibold tracking-wide text-text-muted uppercase">
                    {inline(cell, `${key}-h${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className="border-t border-border first:border-t-0">
                  {row.map((cell, c) => (
                    <td key={c} className="px-3 py-2 align-top">
                      {inline(cell, `${key}-${r}-${c}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const bullet = /^\s*[-*]\s+/;
    const numbered = /^\s*\d+[.)]\s+/;
    const marker = bullet.test(line) ? bullet : numbered.test(line) ? numbered : null;
    if (marker) {
      const items: string[] = [];
      while (i < lines.length && marker.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(marker, ''));
        i += 1;
      }
      const List = marker === bullet ? 'ul' : 'ol';
      blocks.push(
        <List
          key={key}
          className={`mt-2 space-y-1 pl-6 ${List === 'ul' ? 'list-disc' : 'list-decimal'}`}
        >
          {items.map((item, n) => (
            <li key={n}>{inline(item, `${key}-${n}`)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length) {
      const next = lines[i] ?? '';
      if (next.trim() === '' || /^#{1,6}\s/.test(next) || bullet.test(next) || numbered.test(next))
        break;
      if (next.trim().startsWith('|') && isTableSeparator(lines[i + 1] ?? '')) break;
      paragraph.push(next.trim());
      i += 1;
    }
    blocks.push(
      <p key={key} className="mt-2">
        {inline(paragraph.join(' '), key)}
      </p>,
    );
  }
  return <div className="text-text">{blocks}</div>;
}

export type LegalStatus = 'draft' | 'approved';

export interface LegalMeta {
  title: string;
  version: string;
  status: LegalStatus;
  /** ISO date, or null while the document is still a draft. */
  effectiveDate: string | null;
}

export interface LegalSource {
  meta: LegalMeta;
  body: string;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  const match = /^(["'])(.*)\1$/.exec(trimmed);
  return match ? (match[2] ?? '') : trimmed;
}

/** Reads the small YAML header (`key: value` lines) and returns it with the Markdown body. */
export function parseLegalSource(source: string): LegalSource {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!match) throw new Error('Legal document without a YAML header.');
  const fields = new Map<string, string>();
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const separator = line.indexOf(':');
    if (separator > 0)
      fields.set(line.slice(0, separator).trim(), unquote(line.slice(separator + 1)));
  }
  const title = fields.get('title');
  const version = fields.get('version');
  const status = fields.get('status');
  if (!title || !version) throw new Error('Legal header needs `title` and `version`.');
  if (status !== 'draft' && status !== 'approved') {
    throw new Error('Legal header `status` must be `draft` or `approved`.');
  }
  const effective = fields.get('effective_date');
  return {
    meta: {
      title,
      version,
      status,
      effectiveDate: !effective || effective === 'null' ? null : effective,
    },
    body: (match[2] ?? '').trim(),
  };
}

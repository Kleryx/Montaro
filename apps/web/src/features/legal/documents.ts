import { readFileSync } from 'node:fs';
import path from 'node:path';

import { type LegalSource, parseLegalSource } from './parse';
import type { LegalDocSlug } from './version';

/** `docs/legal` of the repository; read while the static pages are built, not at runtime. */
export function legalDir(): string {
  return process.env.MONTARO_LEGAL_DIR ?? path.resolve(process.cwd(), '../../docs/legal');
}

export function loadLegalDocument(
  slug: LegalDocSlug,
  locale: string,
  dir = legalDir(),
): LegalSource {
  const language = locale === 'en' ? 'en' : 'ro';
  return parseLegalSource(readFileSync(path.join(dir, `${slug}.${language}.md`), 'utf-8'));
}

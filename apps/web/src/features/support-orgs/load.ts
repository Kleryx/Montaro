import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { parse } from 'yaml';

import { type Organization, parseOrganizations } from './schema';

/** Citește și validează `content/organizatii.yaml` (build-ul eșuează dacă fișierul e invalid). */
export async function loadOrganizations(): Promise<Organization[]> {
  const file = path.join(process.cwd(), '../../content/organizatii.yaml');
  return parseOrganizations(parse(await readFile(file, 'utf-8')) as unknown);
}

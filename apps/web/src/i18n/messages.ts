import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/** Folder with one subfolder per locale; each `<namespace>.json` file is one namespace. */
export const LOCALES_DIR = path.join(
  /*turbopackIgnore: true*/ process.cwd(),
  '..',
  '..',
  'packages',
  'i18n',
  'locales',
);

export type Messages = Record<string, unknown>;

export async function loadMessages(locale: string, dir: string = LOCALES_DIR): Promise<Messages> {
  const folder = path.join(dir, locale);
  const files = (await readdir(folder)).filter((file) => file.endsWith('.json')).sort();
  const messages: Messages = {};
  for (const file of files) {
    const namespace = file.slice(0, -'.json'.length);
    messages[namespace] = JSON.parse(await readFile(path.join(folder, file), 'utf8')) as unknown;
  }
  return messages;
}

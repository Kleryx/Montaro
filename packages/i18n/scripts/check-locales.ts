import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { parse } from '@formatjs/icu-messageformat-parser';

export const LOCALES = ['ro', 'en'] as const;
const KEBAB_FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.json$/;
const CEDILLA = /[şţŞŢ]/;

type Tree = { [key: string]: string | Tree };

function flatten(tree: unknown, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (tree !== null && typeof tree === 'object' && !Array.isArray(tree)) {
    for (const [key, value] of Object.entries(tree as Tree)) {
      const full = prefix ? `${prefix}.${key}` : key;
      if (value !== null && typeof value === 'object') {
        for (const [k, v] of flatten(value, full)) out.set(k, v);
      } else {
        out.set(full, value);
      }
    }
  }
  return out;
}

/** Problems in a locales folder (`<dir>/<locale>/<namespace>.json`); empty when all is well. */
export function checkLocales(dir: string): string[] {
  const problems: string[] = [];
  const files = new Map<string, Map<string, Map<string, unknown>>>();
  for (const locale of LOCALES) {
    const folder = path.join(dir, locale);
    const byNamespace = new Map<string, Map<string, unknown>>();
    files.set(locale, byNamespace);
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
      problems.push(`${locale}/: folderul lipsește`);
      continue;
    }
    for (const file of readdirSync(folder)
      .filter((f) => f.endsWith('.json'))
      .sort()) {
      const rel = `${locale}/${file}`;
      if (!KEBAB_FILE.test(file))
        problems.push(`${rel}: numele fișierului trebuie să fie kebab-case`);
      let data: unknown;
      try {
        data = JSON.parse(readFileSync(path.join(folder, file), 'utf8'));
      } catch (error) {
        problems.push(`${rel}: JSON invalid (${(error as Error).message})`);
        continue;
      }
      const messages = flatten(data);
      byNamespace.set(file, messages);
      for (const [key, value] of messages) {
        if (typeof value !== 'string') {
          problems.push(`${rel} → ${key}: valoarea trebuie să fie text`);
          continue;
        }
        if (value.trim() === '') problems.push(`${rel} → ${key}: text gol`);
        if (locale === 'ro' && CEDILLA.test(value)) {
          problems.push(`${rel} → ${key}: folosește ș/ț cu virgulă, nu ş/ţ cu sedilă`);
        }
        try {
          parse(value);
        } catch (error) {
          problems.push(`${rel} → ${key}: mesaj ICU invalid (${(error as Error).message})`);
        }
      }
    }
  }
  const [base, ...others] = LOCALES;
  const baseFiles = files.get(base) ?? new Map();
  for (const other of others) {
    const otherFiles = files.get(other) ?? new Map();
    const names = new Set([...baseFiles.keys(), ...otherFiles.keys()]);
    for (const name of [...names].sort()) {
      const a = baseFiles.get(name);
      const b = otherFiles.get(name);
      if (!a) {
        problems.push(`${base}/${name}: fișierul lipsește (există în ${other})`);
        continue;
      }
      if (!b) {
        problems.push(`${other}/${name}: fișierul lipsește (există în ${base})`);
        continue;
      }
      for (const key of a.keys())
        if (!b.has(key)) problems.push(`${other}/${name} → ${key}: cheia lipsește`);
      for (const key of b.keys())
        if (!a.has(key)) problems.push(`${base}/${name} → ${key}: cheia lipsește`);
    }
  }
  return problems;
}

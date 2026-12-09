import AsyncStorage from '@react-native-async-storage/async-storage';

import { openAppDatabase, savedTrails, type AppDatabase } from '@/db';

import { trailSummarySchema, type TrailSummary } from './api';

const LAST_RESULTS_KEY = 'montaro:explore:last-results';
const MAX_CACHED = 50;

/** Removes diacritics, lowercases and turns punctuation into spaces, like the API search. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function saveLastResults(items: readonly TrailSummary[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_RESULTS_KEY, JSON.stringify(items.slice(0, MAX_CACHED)));
  } catch {
    // The cache is a convenience; a failed write must not break the search.
  }
}

export async function loadLastResults(): Promise<TrailSummary[]> {
  try {
    const raw = await AsyncStorage.getItem(LAST_RESULTS_KEY);
    if (!raw) return [];
    return parseSummaries(JSON.parse(raw) as unknown[]);
  } catch {
    return [];
  }
}

function parseSummaries(values: readonly unknown[]): TrailSummary[] {
  const items: TrailSummary[] = [];
  for (const value of values) {
    const parsed = trailSummarySchema.safeParse(value);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

/** Whether a trail matches the text in its name, ref or ends (no diacritics, any case). */
export function matchesText(trail: TrailSummary, q: string): boolean {
  const needle = normalizeText(q);
  if (!needle) return true;
  const haystack = [trail.name, trail.ref, trail.from_name, trail.to_name]
    .filter((part): part is string => typeof part === 'string')
    .map(normalizeText)
    .join(' ');
  return haystack.includes(needle);
}

let database: AppDatabase | undefined;

/** Trails the user saved on the phone, for the offline search. */
export async function loadSavedTrails(q: string, db?: AppDatabase): Promise<TrailSummary[]> {
  try {
    database = db ?? database ?? openAppDatabase();
    const rows = database.select().from(savedTrails).all();
    const values = rows.map((row) => JSON.parse(row.summaryJson) as unknown);
    return parseSummaries(values).filter((trail) => matchesText(trail, q));
  } catch {
    return [];
  }
}

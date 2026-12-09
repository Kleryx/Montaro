/** Local storage of the signal collection: consent flag and the `signal_samples` table (SQLite). */
import { openDatabaseSync } from 'expo-sqlite';

import { MAX_LOCAL_SAMPLES, type SignalSampleBody } from './types';

export interface QueuedSample {
  rowId: number;
  sample: SignalSampleBody;
}

export interface SignalStore {
  /** Off unless the user turned it on. */
  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  /** True when the server was not told yet that the user turned collection off. */
  isDisableUnsent(): boolean;
  setDisableUnsent(unsent: boolean): void;
  add(sample: SignalSampleBody, recordedAtMs: number): void;
  /** The oldest samples, at most `limit`. */
  take(limit: number): QueuedSample[];
  remove(rowIds: number[]): void;
  count(): number;
  clear(): void;
}

interface SampleRow {
  id: number;
  body: string;
}

const DATABASE_NAME = 'montaro-signal.db';
const ENABLED_KEY = 'enabled';
const DISABLE_UNSENT_KEY = 'disable_unsent';

export function createSqliteSignalStore(): SignalStore {
  const db = openDatabaseSync(DATABASE_NAME);
  db.execSync(
    `CREATE TABLE IF NOT EXISTS signal_samples (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       recorded_at_ms INTEGER NOT NULL,
       body TEXT NOT NULL
     );
     CREATE TABLE IF NOT EXISTS signal_state (
       key TEXT PRIMARY KEY NOT NULL,
       value TEXT NOT NULL
     );`,
  );
  const getFlag = (key: string): boolean =>
    db.getFirstSync<{ value: string }>('SELECT value FROM signal_state WHERE key = ?', key)
      ?.value === '1';
  const setFlag = (key: string, on: boolean): void => {
    db.runSync('INSERT OR REPLACE INTO signal_state (key, value) VALUES (?, ?)', key, on ? '1' : '0');
  };
  return {
    isEnabled: () => getFlag(ENABLED_KEY),
    setEnabled: (enabled) => setFlag(ENABLED_KEY, enabled),
    isDisableUnsent: () => getFlag(DISABLE_UNSENT_KEY),
    setDisableUnsent: (unsent) => setFlag(DISABLE_UNSENT_KEY, unsent),
    add(sample, recordedAtMs) {
      db.runSync(
        'INSERT INTO signal_samples (recorded_at_ms, body) VALUES (?, ?)',
        recordedAtMs,
        JSON.stringify(sample),
      );
      db.runSync(
        'DELETE FROM signal_samples WHERE id <= (SELECT MAX(id) FROM signal_samples) - ?',
        MAX_LOCAL_SAMPLES,
      );
    },
    take(limit) {
      const rows = db.getAllSync<SampleRow>(
        'SELECT id, body FROM signal_samples ORDER BY recorded_at_ms ASC, id ASC LIMIT ?',
        limit,
      );
      return rows.map((row) => ({ rowId: row.id, sample: JSON.parse(row.body) as SignalSampleBody }));
    },
    remove(rowIds) {
      for (const id of rowIds) db.runSync('DELETE FROM signal_samples WHERE id = ?', id);
    },
    count: () => db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM signal_samples')?.n ?? 0,
    clear() {
      db.runSync('DELETE FROM signal_samples');
    },
  };
}

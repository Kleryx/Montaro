/** Positions that could not be sent yet: kept on the device for at most 30 minutes. */
import { openDatabaseSync } from 'expo-sqlite';

import type { PositionBody } from './api';

export const QUEUE_RETENTION_MS = 30 * 60 * 1000;

export interface QueuedPosition {
  rowId: number;
  position: PositionBody;
}

export interface PositionQueue {
  add(shareId: string, position: PositionBody, recordedAtMs: number): void;
  /** The oldest positions of this share, at most `limit`. */
  take(shareId: string, limit: number): QueuedPosition[];
  remove(rowIds: number[]): void;
  /** Deletes every position recorded before `beforeMs`. */
  prune(beforeMs: number): void;
  clear(shareId?: string): void;
}

interface Row {
  id: number;
  body: string;
}

const DATABASE_NAME = 'montaro-live-share.db';

export function createSqliteQueue(): PositionQueue {
  const db = openDatabaseSync(DATABASE_NAME);
  db.execSync(
    `CREATE TABLE IF NOT EXISTS live_share_positions (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       share_id TEXT NOT NULL,
       recorded_at_ms INTEGER NOT NULL,
       body TEXT NOT NULL
     );
     CREATE INDEX IF NOT EXISTS live_share_positions_share ON live_share_positions (share_id, recorded_at_ms);`,
  );
  return {
    add(shareId, position, recordedAtMs) {
      db.runSync(
        'INSERT INTO live_share_positions (share_id, recorded_at_ms, body) VALUES (?, ?, ?)',
        shareId,
        recordedAtMs,
        JSON.stringify(position),
      );
    },
    take(shareId, limit) {
      const rows = db.getAllSync<Row>(
        'SELECT id, body FROM live_share_positions WHERE share_id = ? ORDER BY recorded_at_ms ASC, id ASC LIMIT ?',
        shareId,
        limit,
      );
      return rows.map((row) => ({ rowId: row.id, position: JSON.parse(row.body) as PositionBody }));
    },
    remove(rowIds) {
      for (const id of rowIds) db.runSync('DELETE FROM live_share_positions WHERE id = ?', id);
    },
    prune(beforeMs) {
      db.runSync('DELETE FROM live_share_positions WHERE recorded_at_ms < ?', beforeMs);
    },
    clear(shareId) {
      if (shareId === undefined) db.runSync('DELETE FROM live_share_positions');
      else db.runSync('DELETE FROM live_share_positions WHERE share_id = ?', shareId);
    },
  };
}

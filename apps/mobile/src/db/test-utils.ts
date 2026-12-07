/** Test helpers: the same schema on `better-sqlite3` (Node), with the same migration runner. */
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';

import { migrate, type Migration, type SqlDriver } from './migrations';
import * as schema from './schema';

export function driverOf(sqlite: Database.Database): SqlDriver {
  return {
    exec: (sql) => void sqlite.exec(sql),
    all: <T>(sql: string): T[] => sqlite.prepare(sql).all() as T[],
  };
}

export function createTestDatabase(migrations?: readonly Migration[]) {
  const sqlite = new Database(':memory:');
  if (migrations !== undefined) migrate(driverOf(sqlite), migrations);
  else migrate(driverOf(sqlite));
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import { migrate } from './migrations';
import * as schema from './schema';

export const DATABASE_NAME = 'montaro.db';

/** Opens the app database, applies pending migrations and returns the Drizzle client. */
export function openAppDatabase(name: string = DATABASE_NAME) {
  const sqlite = openDatabaseSync(name);
  migrate({
    exec: (sql) => sqlite.execSync(sql),
    all: <T>(sql: string): T[] => sqlite.getAllSync<T>(sql),
  });
  return drizzle(sqlite, { schema });
}

export type AppDatabase = ReturnType<typeof openAppDatabase>;

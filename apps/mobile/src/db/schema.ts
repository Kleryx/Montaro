/**
 * Local SQLite tables of the mobile app, defined once so features do not step on each other.
 * Timestamps are epoch milliseconds. Tokens and other secrets never go here (SecureStore).
 * The SQL that creates these tables lives in `migrations.ts` and must match this file;
 * `__tests__/schema.test.ts` checks the columns of both against each other.
 */
import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const OFFLINE_STATUSES = ['none', 'queued', 'downloading', 'ready', 'error'] as const;
export const REGION_STATUSES = ['queued', 'downloading', 'paused', 'ready', 'error'] as const;
export const ACTIVITY_STATUSES = [
  'recording',
  'paused',
  'finished',
  'queued',
  'synced',
  'error',
] as const;
export const OUTBOX_STATUSES = ['pending', 'error'] as const;

export type OfflineStatus = (typeof OFFLINE_STATUSES)[number];
export type RegionStatus = (typeof REGION_STATUSES)[number];
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

export const savedTrails = sqliteTable('saved_trails', {
  trailId: text('trail_id').primaryKey(),
  slug: text('slug').notNull(),
  summaryJson: text('summary_json').notNull(),
  detailJson: text('detail_json'),
  profileJson: text('profile_json'),
  savedAt: integer('saved_at').notNull(),
  offlineStatus: text('offline_status', { enum: OFFLINE_STATUSES }).notNull().default('none'),
  offlinePackNamesJson: text('offline_pack_names_json').notNull().default('[]'),
  dataUpdatedAt: integer('data_updated_at'),
});

export const savedPlans = sqliteTable('saved_plans', {
  planId: text('plan_id').primaryKey(),
  json: text('json').notNull(),
  offlineStatus: text('offline_status', { enum: OFFLINE_STATUSES }).notNull().default('none'),
  offlinePackNamesJson: text('offline_pack_names_json').notNull().default('[]'),
  dataUpdatedAt: integer('data_updated_at'),
});

export const poisCache = sqliteTable(
  'pois_cache',
  {
    id: text('id').primaryKey(),
    trailId: text('trail_id'),
    planId: text('plan_id'),
    json: text('json').notNull(),
    cachedAt: integer('cached_at').notNull(),
  },
  (table) => [
    index('ix_pois_cache_trail').on(table.trailId),
    index('ix_pois_cache_plan').on(table.planId),
  ],
);

export const offlineRegions = sqliteTable('offline_regions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  bboxJson: text('bbox_json').notNull(),
  minZoom: integer('min_zoom').notNull(),
  maxZoom: integer('max_zoom').notNull(),
  status: text('status', { enum: REGION_STATUSES }).notNull().default('queued'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  packName: text('pack_name'),
  dataVersion: text('data_version'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const activitiesLocal = sqliteTable('activities_local', {
  clientId: text('client_id').primaryKey(),
  serverId: text('server_id'),
  type: text('type').notNull(),
  name: text('name'),
  startedAt: integer('started_at').notNull(),
  finishedAt: integer('finished_at'),
  status: text('status', { enum: ACTIVITY_STATUSES }).notNull().default('recording'),
  // Private by default: nothing becomes visible to others without an explicit action.
  visibility: text('visibility').notNull().default('private'),
  statsJson: text('stats_json'),
  error: text('error'),
});

export const activityPoints = sqliteTable(
  'activity_points',
  {
    clientId: text('client_id').notNull(),
    seq: integer('seq').notNull(),
    lon: real('lon').notNull(),
    lat: real('lat').notNull(),
    ele: real('ele'),
    t: integer('t').notNull(),
    accuracy: real('accuracy'),
  },
  (table) => [index('ix_activity_points_client_seq').on(table.clientId, table.seq)],
);

export const outbox = sqliteTable('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  kind: text('kind').notNull(),
  method: text('method').notNull(),
  path: text('path').notNull(),
  bodyJson: text('body_json'),
  // Unique when set: a second request with the same key is rejected, not queued twice.
  dedupeKey: text('dedupe_key').unique(),
  createdAt: integer('created_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: integer('next_attempt_at'),
  lastError: text('last_error'),
  status: text('status', { enum: OUTBOX_STATUSES }).notNull().default('pending'),
});

export const liveShareQueue = sqliteTable('live_share_queue', {
  shareId: text('share_id').notNull(),
  lon: real('lon').notNull(),
  lat: real('lat').notNull(),
  accuracy: real('accuracy'),
  recordedAt: integer('recorded_at').notNull(),
  battery: real('battery'),
});

export const signalSamples = sqliteTable('signal_samples', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  lon: real('lon').notNull(),
  lat: real('lat').notNull(),
  recordedAt: integer('recorded_at').notNull(),
  networkType: text('network_type'),
  level: integer('level'),
  carrier: text('carrier'),
  uploaded: integer('uploaded', { mode: 'boolean' }).notNull().default(false),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
});

export const tables = {
  savedTrails,
  savedPlans,
  poisCache,
  offlineRegions,
  activitiesLocal,
  activityPoints,
  outbox,
  liveShareQueue,
  signalSamples,
  settings,
};

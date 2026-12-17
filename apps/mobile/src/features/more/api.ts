import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/**
 * The server calls behind the pages the web already has (#1483): the same endpoints and fields as
 * `apps/web/src/features/*`. Nothing is filled in here: a missing value stays `null` and the
 * screens show „necunoscut”.
 */

const empty = z.unknown();
const point = z.object({ type: z.literal('Point'), coordinates: z.array(z.number()) });
const localized = z.record(z.string(), z.string());

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const pairs = Object.entries(params).filter(
    (entry): entry is [string, string | number | boolean] => entry[1] !== null && entry[1] !== undefined && entry[1] !== '',
  );
  if (pairs.length === 0) return '';
  return `?${pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}`;
}

// ── Știri ────────────────────────────────────────────────────────────────────────────────────

export const NEWS_CATEGORIES = ['safety', 'weather', 'trails', 'gear', 'nature', 'winter', 'community'] as const;

const newsItemSchema = z.object({
  id: z.string(),
  source_name: z.string().nullable().optional(),
  source_type: z.string().nullable().optional(),
  publisher: z.string().nullable().optional(),
  title: z.string(),
  url: z.string(),
  summary: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  published_at: z.string().nullable().optional(),
});
export type NewsItem = z.infer<typeof newsItemSchema>;

const newsPageSchema = z.object({
  items: z.array(newsItemSchema),
  next_cursor: z.string().nullable().optional(),
  total: z.number().nullable().optional(),
  // Doar pe prima pagină: numărul de articole pe tip și pe subiect, cu celelalte filtre aplicate.
  counts: z
    .object({
      types: z.record(z.string(), z.number()),
      categories: z.record(z.string(), z.number()),
    })
    .nullable()
    .optional(),
});
export type NewsPage = z.infer<typeof newsPageSchema>;

export const fetchNews = (
  params: { category?: string | null; q?: string; cursor?: string | null },
  signal?: AbortSignal,
) =>
  apiFetch(
    `/api/v1/news${query({ category: params.category, q: params.q?.trim(), cursor: params.cursor, limit: 20 })}`,
    { schema: newsPageSchema, signal },
  );

// ── Vârfuri ──────────────────────────────────────────────────────────────────────────────────

const peakSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  ele_m: z.number().nullable().optional(),
  massif: z.string().nullable().optional(),
  geometry: point.nullable().optional(),
  distance_m: z.number().nullable().optional(),
});
export type Peak = z.infer<typeof peakSchema>;

const peakPageSchema = z.object({
  items: z.array(peakSchema),
  total: z.number().nullable().optional(),
  offset: z.number().optional(),
  limit: z.number().optional(),
});

export const PEAK_PAGE = 30;

export const fetchPeaks = (params: { q?: string; offset: number }, signal?: AbortSignal) =>
  apiFetch(`/api/v1/pois/peaks${query({ q: params.q?.trim(), limit: PEAK_PAGE, offset: params.offset })}`, {
    schema: peakPageSchema,
    signal,
  });

// ── Ture de grup ─────────────────────────────────────────────────────────────────────────────

export const TOUR_LEVELS = ['beginner', 'intermediate', 'experienced'] as const;
export type TourLevel = (typeof TOUR_LEVELS)[number];

const coverSchema = z
  .object({ urls: z.record(z.string(), z.string()).optional(), alt_text: z.string().nullable().optional() })
  .passthrough();

const tourSchema = z.object({
  id: z.string(),
  title: z.string(),
  organizer: z.object({ id: z.string(), display_name: z.string(), avatar: z.string().nullable().optional() }),
  guide_verified_at: z.string().nullable().optional(),
  trail: z
    .object({
      id: z.string(),
      name: z.string(),
      slug: z.string().nullable().optional(),
      length_m: z.number().nullable().optional(),
      ascent_m: z.number().nullable().optional(),
      duration_s: z.number().nullable().optional(),
      cover: coverSchema.nullable().optional(),
    })
    .nullable()
    .optional(),
  plan: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
  start_at: z.string(),
  meeting_point: z.object({ lon: z.number(), lat: z.number(), label: z.string().nullable().optional() }).nullable().optional(),
  difficulty: z.string(),
  required_level: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  capacity: z.number(),
  participant_count: z.number(),
  seats_left: z.number(),
  cost: z.object({ amount: z.number(), currency: z.string() }).nullable().optional(),
  included: z.string().nullable().optional(),
  gear: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  status: z.string(),
  is_organizer: z.boolean(),
  joined: z.boolean(),
  my_status: z.string().nullable().optional(),
});
export type Tour = z.infer<typeof tourSchema>;

const tourPageSchema = z.object({ items: z.array(tourSchema), next_cursor: z.string().nullable().optional() });

export const fetchTours = (params: { free?: boolean; cursor?: string | null }, signal?: AbortSignal) =>
  apiFetch(`/api/v1/group-tours${query({ free: params.free ? true : null, cursor: params.cursor, limit: 20 })}`, {
    schema: tourPageSchema,
    signal,
  });

export const fetchMyTours = (signal?: AbortSignal) =>
  apiFetch('/api/v1/group-tours/mine', { schema: tourPageSchema, signal });

export const fetchTour = (id: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/group-tours/${encodeURIComponent(id)}`, { schema: tourSchema, signal });

export const joinTour = (id: string, level: TourLevel) =>
  apiFetch(`/api/v1/group-tours/${encodeURIComponent(id)}/join`, { method: 'POST', body: { level }, schema: empty });

export const leaveTour = (id: string) =>
  apiFetch(`/api/v1/group-tours/${encodeURIComponent(id)}/join`, { method: 'DELETE', schema: empty });

// ── Favorite ─────────────────────────────────────────────────────────────────────────────────

export type FavoriteKind = 'trail' | 'place';
export const favoriteIdsKey = ['favorites', 'ids'] as const;

const favoriteIdsSchema = z.object({ trails: z.array(z.string()), places: z.array(z.string()) });
export type FavoriteIds = z.infer<typeof favoriteIdsSchema>;

const favoritePlaceSchema = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string().nullable(),
  ele_m: z.number().nullable().optional(),
  saved_at: z.string(),
});
export type FavoritePlace = z.infer<typeof favoritePlaceSchema>;

export const fetchFavoriteIds = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/favorites/ids', { schema: favoriteIdsSchema, signal });

export const fetchFavoritePlaces = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/favorites/places', { schema: z.object({ items: z.array(favoritePlaceSchema) }), signal });

export const setFavorite = (kind: FavoriteKind, id: string, on: boolean) =>
  apiFetch(`/api/v1/me/favorites/${kind}/${encodeURIComponent(id)}`, {
    method: on ? 'PUT' : 'DELETE',
    schema: empty,
  });

const savedTrailSchema = z.object({
  trail: z
    .object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      length_m: z.number().nullable().optional(),
      ascent_m: z.number().nullable().optional(),
      duration_s: z.number().nullable().optional(),
    })
    .passthrough(),
  saved_at: z.string(),
});
export type SavedTrail = z.infer<typeof savedTrailSchema>;

export const fetchSavedTrails = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/saved-trails?limit=100', {
    schema: z.object({ items: z.array(savedTrailSchema) }),
    signal,
  });

// ── Activitatea mea (statistici) ─────────────────────────────────────────────────────────────

export const STAT_PERIODS = ['week', 'month', 'year'] as const;
export type StatPeriod = (typeof STAT_PERIODS)[number];

const bucketSchema = z.object({
  start: z.string(),
  count: z.number(),
  distance_m: z.number(),
  moving_time_s: z.number(),
  ascent_m: z.number(),
});
export type StatBucket = z.infer<typeof bucketSchema>;

const statsSchema = z.object({
  period: z.string(),
  buckets: z.array(bucketSchema),
  totals: z.object({
    count: z.number(),
    distance_m: z.number(),
    moving_time_s: z.number(),
    ascent_m: z.number(),
  }),
});
export type Stats = z.infer<typeof statsSchema>;

/** The same interval as the web (#activity-dashboard): five years by year, else that year. */
export function statsRange(period: StatPeriod, year: number): { from: string; to: string } {
  const from = period === 'year' ? year - 4 : year;
  return { from: `${from}-01-01`, to: `${year}-12-31` };
}

export const fetchStats = (period: StatPeriod, year: number, signal?: AbortSignal) => {
  const { from, to } = statsRange(period, year);
  return apiFetch(`/api/v1/activities/stats${query({ from, to, period })}`, { schema: statsSchema, signal });
};

// ── Comunitate ───────────────────────────────────────────────────────────────────────────────

export const FEED_SCOPES = ['following', 'for_you', 'nearby'] as const;
export type FeedScope = (typeof FEED_SCOPES)[number];

const authorSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  avatar: z.string().nullable().optional(),
});

const postSchema = z.object({
  id: z.string(),
  type: z.string(),
  author: authorSchema,
  text: z.string().nullable().optional(),
  photos: z
    .array(z.object({ urls: z.record(z.string(), z.string()).optional() }).passthrough())
    .default([]),
  reaction_counts: z.record(z.string(), z.number()).nullable().optional(),
  my_reaction: z.string().nullable().optional(),
  comment_count: z.number().nullable().optional(),
  created_at: z.string(),
});
export type Post = z.infer<typeof postSchema>;

export const fetchFeed = (scope: FeedScope, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(
    `/api/v1/community/feed${query({ scope, limit: 20, cursor })}`,
    { schema: z.object({ items: z.array(postSchema), next_cursor: z.string().nullable().optional() }), signal },
  );

const conversationSchema = z.object({
  id: z.string(),
  kind: z.string(),
  title: z.string().nullable().optional(),
  members: z.array(authorSchema.passthrough()).default([]),
  last_message: z
    .object({ text: z.string().nullable().optional(), created_at: z.string() })
    .passthrough()
    .nullable()
    .optional(),
  unread: z.union([z.number(), z.boolean()]).nullable().optional(),
});
export type Conversation = z.infer<typeof conversationSchema>;

export const fetchConversations = (signal?: AbortSignal) =>
  apiFetch('/api/v1/community/conversations', {
    schema: z.object({ items: z.array(conversationSchema) }).passthrough(),
    signal,
  });

const messageSchema = z
  .object({
    id: z.string(),
    author: authorSchema.nullable().optional(),
    text: z.string().nullable().optional(),
    created_at: z.string(),
  })
  .passthrough();
export type Message = z.infer<typeof messageSchema>;

export const fetchMessages = (id: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/community/conversations/${encodeURIComponent(id)}/messages`, {
    schema: z.object({ items: z.array(messageSchema) }).passthrough(),
    signal,
  });

export const sendMessage = (id: string, text: string) =>
  apiFetch(`/api/v1/community/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    body: { text },
    schema: empty,
  });

export const markConversationRead = (id: string) =>
  apiFetch(`/api/v1/community/conversations/${encodeURIComponent(id)}/read`, { method: 'PUT', schema: empty });

const friendSchema = z.object({
  user: authorSchema,
  handle: z.string().nullable().optional(),
  since: z.string().nullable().optional(),
});
export type Friend = z.infer<typeof friendSchema>;

export const fetchFriends = (signal?: AbortSignal) =>
  apiFetch('/api/v1/community/friends', { schema: z.object({ items: z.array(friendSchema) }).passthrough(), signal });

// ── Notificări ───────────────────────────────────────────────────────────────────────────────

const notificationSchema = z.object({
  id: z.string(),
  kind: z.string(),
  category: z.string().nullable().optional(),
  title: localized,
  body: localized.nullable().optional(),
  url: z.string().nullable().optional(),
  count: z.number().nullable().optional(),
  created_at: z.string(),
  read_at: z.string().nullable(),
});
export type AppNotification = z.infer<typeof notificationSchema>;

export const fetchNotifications = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/notifications?limit=50', {
    schema: z.object({ items: z.array(notificationSchema), next_cursor: z.string().nullable().optional() }),
    signal,
  });

export const readAllNotifications = () =>
  apiFetch('/api/v1/me/notifications/read-all', { method: 'POST', schema: empty });

export const readNotification = (id: string) =>
  apiFetch(`/api/v1/me/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', schema: empty });

// ── Alerte oficiale ──────────────────────────────────────────────────────────────────────────

const alertSchema = z.object({
  id: z.string(),
  type: z.string(),
  severity: z.string(),
  title: localized,
  body: localized.nullable().optional(),
  source: z.object({ name: z.string(), url: z.string().nullable().optional() }).nullable().optional(),
  published_at: z.string().nullable().optional(),
  valid_from: z.string().nullable().optional(),
  valid_until: z.string().nullable().optional(),
  active_now: z.boolean().nullable().optional(),
});
export type OfficialAlert = z.infer<typeof alertSchema>;

export const fetchAlerts = (signal?: AbortSignal) =>
  apiFetch('/api/v1/alerts', { schema: z.object({ items: z.array(alertSchema) }).passthrough(), signal });

// ── Evenimente ───────────────────────────────────────────────────────────────────────────────

const eventSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.string(),
  starts_on: z.string(),
  ends_on: z.string().nullable(),
  place_name: z.string(),
  organizer_name: z.string(),
  official_url: z.string(),
  description: z.string().nullable(),
});
export type MountainEvent = z.infer<typeof eventSchema>;

export const fetchEvents = (signal?: AbortSignal) =>
  apiFetch('/api/v1/events', { schema: z.object({ items: z.array(eventSchema) }), signal });

// ── Ghizi ────────────────────────────────────────────────────────────────────────────────────

const guideSchema = z.object({
  user_id: z.string(),
  display_name: z.string(),
  languages: z.array(z.string()).default([]),
  areas: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
});
export type Guide = z.infer<typeof guideSchema>;

export const fetchGuides = (signal?: AbortSignal) =>
  apiFetch('/api/v1/verified-guides', {
    schema: z.object({ items: z.array(guideSchema), next_cursor: z.string().nullable().optional() }),
    signal,
  });

// ── Echipament ───────────────────────────────────────────────────────────────────────────────

const gearItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  checked: z.boolean(),
  inventory_item_id: z.string().nullable().optional(),
  weight_g: z.number().nullable().optional(),
});
export type GearItem = z.infer<typeof gearItemSchema>;

const gearListSchema = z.object({
  id: z.string(),
  name: z.string(),
  trail_id: z.string().nullable().optional(),
  plan_id: z.string().nullable().optional(),
  items: z.array(gearItemSchema),
  total_weight_g: z.number().nullable().optional(),
  unknown_weight_count: z.number().optional(),
});
export type GearList = z.infer<typeof gearListSchema>;

export const fetchGearLists = (signal?: AbortSignal) =>
  apiFetch('/api/v1/gear/lists', {
    schema: z.object({ items: z.array(gearListSchema), next_cursor: z.string().nullable().optional() }),
    signal,
  });

export const fetchGearList = (id: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/gear/lists/${encodeURIComponent(id)}`, { schema: gearListSchema, signal });

export const updateGearList = (id: string, items: GearItem[]) =>
  apiFetch(`/api/v1/gear/lists/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: {
      items: items.map(({ id: itemId, name, checked, inventory_item_id, weight_g }) => ({
        id: itemId,
        name,
        checked,
        inventory_item_id: inventory_item_id ?? null,
        weight_g: weight_g ?? null,
      })),
    },
    schema: gearListSchema,
  });

// ── Planificator ─────────────────────────────────────────────────────────────────────────────

export const PLANNER_PROFILES = ['hiking', 'mtb', 'bicycle', 'running'] as const;
export type PlannerProfile = (typeof PLANNER_PROFILES)[number];

const nullableInt = z.number().nullable();

const routeSchema = z.object({
  geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(z.array(z.number())) }),
  stats: z.object({
    length_m: z.number(),
    ascent_m: nullableInt,
    descent_m: nullableInt,
    duration_s: nullableInt,
    min_ele_m: nullableInt,
    max_ele_m: nullableInt,
  }),
  trails_used: z
    .array(z.object({ slug: z.string(), name: z.string().nullable(), length_m: z.number() }).passthrough())
    .default([]),
  attribution: z.array(z.string()).default([]),
});
export type PlannedRoute = z.infer<typeof routeSchema>;

export const fetchRoute = (waypoints: { lon: number; lat: number }[], profile: PlannerProfile, signal?: AbortSignal) =>
  apiFetch('/api/v1/routing/route', {
    method: 'POST',
    body: { waypoints, profile },
    schema: routeSchema.passthrough(),
    signal,
  });

const planSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    profile: z.string(),
    stats: z
      .object({ length_m: z.number().nullable(), ascent_m: z.number().nullable(), duration_s: z.number().nullable() })
      .passthrough(),
    updated_at: z.string(),
  })
  .passthrough();
export type PlanSummary = z.infer<typeof planSummarySchema>;

export const fetchPlans = (signal?: AbortSignal) =>
  apiFetch('/api/v1/plans?limit=20', {
    schema: z.object({ items: z.array(planSummarySchema), next_cursor: z.string().nullable().optional() }),
    signal,
  });

/** Saves the route as a plan, as the web's planner does (no trip, no camps). */
export const savePlan = (name: string, profile: PlannerProfile, waypoints: { lon: number; lat: number }[]) =>
  apiFetch('/api/v1/plans', {
    method: 'POST',
    body: {
      name,
      description: null,
      profile,
      activity: profile,
      waypoints,
      camps: [],
      trip: { departure_at: null, return_at: null, notes: '', gear: [] },
    },
    schema: z.object({ id: z.string() }).passthrough(),
  });

// ── Admin ────────────────────────────────────────────────────────────────────────────────────

export const ADMIN_ACCESS_ROLES: readonly string[] = ['moderator', 'editor', 'admin', 'park_admin'];

export function hasAdminAccess(roles: readonly string[]): boolean {
  return roles.some((role) => ADMIN_ACCESS_ROLES.includes(role));
}

const queueItemSchema = z.object({
  id: z.string(),
  target: z.object({ type: z.string(), id: z.string() }),
  flags_count: z.number(),
  reasons: z.array(z.string()),
  preview: z.object({
    text: z.string().nullable(),
    image_url: z.string().nullable(),
    author: z.object({ id: z.string(), display_name: z.string() }).nullable(),
  }),
  auto_hidden: z.boolean(),
  created_at: z.string(),
  status: z.string(),
});
export type QueueItem = z.infer<typeof queueItemSchema>;

export const fetchModerationQueue = (signal?: AbortSignal) =>
  apiFetch('/api/v1/admin/moderation/queue?status=open', {
    schema: z.object({ items: z.array(queueItemSchema), next_cursor: z.string().nullable().optional() }),
    signal,
  });

export type ModerationAction = 'approve' | 'hide' | 'delete' | 'warn';

export const decideModeration = (id: string, action: ModerationAction) =>
  apiFetch(`/api/v1/admin/moderation/items/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    body: { action, note: '', ban_user_days: null },
    schema: empty,
  });

const markingReportSchema = z.object({
  id: z.string(),
  trail_name: z.string().nullable(),
  kind: z.string(),
  text: z.string().nullable(),
  observed_on: z.string(),
  status: z.string(),
  created_at: z.string(),
});
export type MarkingReport = z.infer<typeof markingReportSchema>;

export const fetchMarkingReports = (signal?: AbortSignal) =>
  apiFetch('/api/v1/admin/marking-reports?status=open', {
    schema: z.object({ items: z.array(markingReportSchema) }),
    signal,
  });

export const setMarkingReportStatus = (id: string, status: 'forwarded' | 'fixed' | 'rejected') =>
  apiFetch(`/api/v1/admin/marking-reports/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status },
    schema: empty,
  });

const feedbackNoteSchema = z.object({
  id: z.string(),
  type: z.string(),
  text: z.string(),
  url: z.string(),
  author: z.object({ id: z.string(), display_name: z.string().nullable() }),
  status: z.string(),
  created_at: z.string(),
});
export type FeedbackNote = z.infer<typeof feedbackNoteSchema>;

export const fetchFeedbackNotes = (signal?: AbortSignal) =>
  apiFetch('/api/v1/feedback-notes?status=nou', {
    schema: z.object({ items: z.array(feedbackNoteSchema), next_cursor: z.string().nullable().optional() }),
    signal,
  });

export const setFeedbackNoteStatus = (id: string, status: 'preluat' | 'rezolvat' | 'respins') =>
  apiFetch(`/api/v1/feedback-notes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status },
    schema: empty,
  });

const adminEventSchema = eventSchema.extend({ status: z.string() });
export type AdminEvent = z.infer<typeof adminEventSchema>;

export const fetchPendingEvents = (signal?: AbortSignal) =>
  apiFetch('/api/v1/admin/events?status=pending', {
    schema: z.object({ items: z.array(adminEventSchema) }),
    signal,
  });

export const setEventStatus = (id: string, status: 'approved' | 'rejected') =>
  apiFetch(`/api/v1/admin/events/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status },
    schema: empty,
  });

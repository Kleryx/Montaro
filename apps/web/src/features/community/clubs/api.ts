import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

import { authorSchema, postPageSchema } from '../schemas';

export const CLUB_TYPES = ['region', 'activity', 'private'] as const;
export type ClubType = (typeof CLUB_TYPES)[number];
export const INTERESTS = [
  'hiking',
  'trail_running',
  'families',
  'beginners',
  'photography',
  'mtb',
  'ski_touring',
  'other',
] as const;
export type Interest = (typeof INTERESTS)[number];
export const ROLES = ['admin', 'moderator', 'member'] as const;
export type ClubRole = (typeof ROLES)[number];
export const RSVPS = ['going', 'maybe', 'not_going'] as const;
export type EventRsvp = (typeof RSVPS)[number];

export const MAX_NAME = 80;
export const MAX_DESCRIPTION = 1000;
export const MAX_RULES = 1500;
export const MAX_TOPIC_TITLE = 120;
export const MAX_TOPIC_TEXT = 4000;
export const MAX_TOPIC_COMMENT = 1000;
export const MAX_EVENT_TITLE = 120;
export const MAX_EVENT_PLACE = 120;
export const MAX_EVENT_DESCRIPTION = 1000;
export const MAX_POST_TEXT = 2000;

const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_cursor: z.string().nullable() });

export const clubSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  club_type: z.enum(CLUB_TYPES),
  interest: z.enum(INTERESTS).nullable(),
  county: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  rules: z.string(),
  member_count: z.number(),
  my_role: z.enum(ROLES).nullable(),
  created_at: z.string(),
});
export type Club = z.infer<typeof clubSchema>;
const clubPage = pageOf(clubSchema);

const memberSchema = z.object({
  user: authorSchema,
  role: z.enum(ROLES),
  joined_at: z.string(),
});
export type Member = z.infer<typeof memberSchema>;

const topicSchema = z.object({
  id: z.string(),
  club_id: z.string(),
  author: authorSchema,
  title: z.string(),
  text: z.string(),
  pinned: z.boolean(),
  locked: z.boolean(),
  comment_count: z.number(),
  last_activity_at: z.string(),
  created_at: z.string(),
});
export type Topic = z.infer<typeof topicSchema>;

const topicCommentSchema = z.object({
  id: z.string(),
  topic_id: z.string(),
  author: authorSchema,
  text: z.string(),
  created_at: z.string(),
});
export type TopicComment = z.infer<typeof topicCommentSchema>;

const linkSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  slug: z.string().nullable().optional(),
});
const eventSchema = z.object({
  id: z.string(),
  club_id: z.string(),
  title: z.string(),
  starts_at: z.string(),
  place_name: z.string().nullable(),
  description: z.string().nullable(),
  trail: linkSchema.nullable(),
  event: linkSchema.nullable(),
  plan_id: z.string().nullable(),
  created_by: authorSchema,
  going_count: z.number(),
  maybe_count: z.number(),
  my_rsvp: z.enum(RSVPS).nullable(),
});
export type ClubEvent = z.infer<typeof eventSchema>;

const invitationSchema = z.object({ invite_url: z.string(), expires_at: z.string() });
const emptySchema = z.unknown();

const BASE = '/api/v1/community/clubs';
const enc = encodeURIComponent;

export const clubsKey = ['community', 'clubs'] as const;
export const clubKey = (id: string) => ['community', 'club', id] as const;
export const topicsKey = (id: string) => ['community', 'club', id, 'topics'] as const;
export const topicKey = (id: string, topicId: string) =>
  ['community', 'club', id, 'topic', topicId] as const;
export const topicCommentsKey = (id: string, topicId: string) =>
  ['community', 'club', id, 'topic', topicId, 'comments'] as const;
export const clubPostsKey = (id: string) => ['community', 'club', id, 'posts'] as const;
export const eventsKey = (id: string) => ['community', 'club', id, 'events'] as const;
export const membersKey = (id: string) => ['community', 'club', id, 'members'] as const;

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '' && value !== false) {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export interface ClubFilters {
  q: string;
  club_type: ClubType | '';
  interest: Interest | '';
  county_id: string | null;
  mine: boolean;
}

export const fetchClubs = (filters: ClubFilters, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(`${BASE}${query({ ...filters, cursor, limit: 20 })}`, { schema: clubPage, signal });

export const fetchClub = (id: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/${enc(id)}`, { schema: clubSchema, signal });

export interface ClubBody {
  name: string;
  description: string;
  club_type: ClubType;
  interest: Interest | null;
  county_id: string | null;
  rules: string;
}

export const createClub = (body: ClubBody) =>
  apiFetch(BASE, { method: 'POST', body, schema: clubSchema });

export const updateClub = (
  id: string,
  body: Partial<Pick<ClubBody, 'name' | 'description' | 'rules' | 'interest' | 'county_id'>>,
) => apiFetch(`${BASE}/${enc(id)}`, { method: 'PATCH', body, schema: clubSchema });

export const deleteClub = (id: string) =>
  apiFetch(`${BASE}/${enc(id)}`, { method: 'DELETE', schema: emptySchema });

export const joinClub = (id: string, acceptRules: boolean, token: string | null = null) =>
  apiFetch(`${BASE}/${enc(id)}/join`, {
    method: 'POST',
    body: { accept_rules: acceptRules, token },
    schema: clubSchema,
  });

export const previewInvitation = (token: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/invitation`, { method: 'POST', body: { token }, schema: clubSchema, signal });

export const joinWithInvitation = (token: string, acceptRules: boolean) =>
  apiFetch(`${BASE}/join`, {
    method: 'POST',
    body: { token, accept_rules: acceptRules },
    schema: clubSchema,
  });

export const createInvite = (id: string) =>
  apiFetch(`${BASE}/${enc(id)}/invites`, { method: 'POST', schema: invitationSchema });

export const fetchMembers = (id: string, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(`${BASE}/${enc(id)}/members${query({ cursor, limit: 50 })}`, {
    schema: pageOf(memberSchema),
    signal,
  });

export const setRole = (id: string, userId: string, role: ClubRole) =>
  apiFetch(`${BASE}/${enc(id)}/members/${enc(userId)}/role`, {
    method: 'PUT',
    body: { role },
    schema: memberSchema,
  });

export const removeMember = (id: string, userId: string, ban: boolean) =>
  apiFetch(`${BASE}/${enc(id)}/members/${enc(userId)}${query({ ban })}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

export const fetchClubPosts = (id: string, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(`${BASE}/${enc(id)}/posts${query({ cursor, limit: 20 })}`, {
    schema: postPageSchema,
    signal,
  });

/** A post for the members of the club only: `visibility: group`. */
export const createClubPost = (id: string, text: string) =>
  apiFetch('/api/v1/community/posts', {
    method: 'POST',
    body: { type: 'question', text, ref: null, visibility: 'group', group_id: id, photos: [] },
    schema: z.object({ id: z.string() }).passthrough(),
  });

export const fetchTopics = (id: string, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(`${BASE}/${enc(id)}/topics${query({ cursor, limit: 20 })}`, {
    schema: pageOf(topicSchema),
    signal,
  });

export const fetchTopic = (id: string, topicId: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/${enc(id)}/topics/${enc(topicId)}`, { schema: topicSchema, signal });

export const createTopic = (id: string, body: { title: string; text: string }) =>
  apiFetch(`${BASE}/${enc(id)}/topics`, { method: 'POST', body, schema: topicSchema });

export const patchTopic = (
  id: string,
  topicId: string,
  body: { pinned?: boolean; locked?: boolean },
) =>
  apiFetch(`${BASE}/${enc(id)}/topics/${enc(topicId)}`, {
    method: 'PATCH',
    body,
    schema: topicSchema,
  });

export const deleteTopic = (id: string, topicId: string) =>
  apiFetch(`${BASE}/${enc(id)}/topics/${enc(topicId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

export const fetchTopicComments = (
  id: string,
  topicId: string,
  cursor: string | null,
  signal?: AbortSignal,
) =>
  apiFetch(`${BASE}/${enc(id)}/topics/${enc(topicId)}/comments${query({ cursor, limit: 50 })}`, {
    schema: pageOf(topicCommentSchema),
    signal,
  });

export const createTopicComment = (id: string, topicId: string, text: string) =>
  apiFetch(`${BASE}/${enc(id)}/topics/${enc(topicId)}/comments`, {
    method: 'POST',
    body: { text },
    schema: topicCommentSchema,
  });

export const deleteTopicComment = (id: string, topicId: string, commentId: string) =>
  apiFetch(`${BASE}/${enc(id)}/topics/${enc(topicId)}/comments/${enc(commentId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

export const fetchEvents = (id: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/${enc(id)}/events`, { schema: pageOf(eventSchema), signal });

export interface EventBody {
  title: string;
  starts_at: string;
  place_name: string | null;
  description: string | null;
  trail_id: string | null;
}

export const createEvent = (id: string, body: EventBody) =>
  apiFetch(`${BASE}/${enc(id)}/events`, { method: 'POST', body, schema: eventSchema });

export const deleteEvent = (id: string, eventId: string) =>
  apiFetch(`${BASE}/${enc(id)}/events/${enc(eventId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

export const answerEvent = (id: string, eventId: string, status: EventRsvp) =>
  apiFetch(`${BASE}/${enc(id)}/events/${enc(eventId)}/rsvp`, {
    method: 'PUT',
    body: { status },
    schema: eventSchema,
  });

const KNOWN_ERRORS = [
  'rate_limited',
  'rules_not_accepted',
  'club_rules_not_accepted',
  'banned_from_club',
  'club_full',
  'topic_locked',
  'too_many_pinned',
  'admin_cannot_leave',
  'invite_expired',
  'not_a_member',
  'forbidden',
  'validation_error',
  'network_error',
  'suspended',
] as const;

/** The key under `errors.*` of the `community-clubs` messages; never a made-up success. */
export function clubErrorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'unauthorized';
    if (error.status === 404) return 'not_found';
    if (error.status === 429) return 'rate_limited';
    const code = error.code;
    if ((KNOWN_ERRORS as readonly string[]).includes(code)) return code;
  }
  return 'generic';
}

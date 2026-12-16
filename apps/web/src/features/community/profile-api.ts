import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const MAX_BIO = 280;
export const MAX_REGIONS = 5;
export const MAX_SHOWCASE = 3;

const authorSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  avatar: z.string().nullable().optional(),
});

const regionSchema = z.object({ id: z.string(), name: z.string() });

/** The part of an activity post that the profile shows; the API never sends an exact track. */
const recentTripSchema = z.object({
  id: z.string(),
  text: z.string(),
  created_at: z.string(),
  ref: z.object({ name: z.string().nullable() }).nullable(),
  share: z
    .object({
      day: z.string().nullable(),
      stats: z
        .object({
          distance_m: z.number().nullable(),
          ascent_m: z.number().nullable(),
          moving_time_s: z.number().nullable(),
        })
        .nullable(),
    })
    .nullable(),
});
export type RecentTrip = z.infer<typeof recentTripSchema>;

export const publicProfileSchema = z.object({
  user: authorSchema,
  handle: z.string(),
  is_self: z.boolean(),
  bio: z.string().nullable(),
  regions: z.array(regionSchema).nullable(),
  showcase: z
    .array(z.object({ id: z.string(), group: z.string(), tier: z.string(), unlocked_at: z.string() }))
    .nullable(),
  recent_trips: z.array(recentTripSchema).nullable(),
  follower_count: z.number().nullable(),
  following: z.boolean(),
  can_follow: z.boolean(),
  blocked: z.boolean(),
});
export type PublicProfile = z.infer<typeof publicProfileSchema>;

export const profileKey = (handle: string) => ['community', 'profile', handle] as const;

export function fetchPublicProfile(handle: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/community/profiles/${encodeURIComponent(handle)}`, {
    schema: publicProfileSchema,
    signal,
  });
}

const followSchema = z.object({ user_id: z.string(), following: z.boolean() });

export function setFollow(userId: string, follow: boolean) {
  return apiFetch(`/api/v1/community/users/${encodeURIComponent(userId)}/follow`, {
    method: follow ? 'PUT' : 'DELETE',
    schema: followSchema,
  });
}

export const FOLLOW_POLICIES = ['everyone', 'nobody'] as const;
export type FollowPolicy = (typeof FOLLOW_POLICIES)[number];

export const SHOW_FLAGS = [
  'show_bio',
  'show_regions',
  'show_showcase',
  'show_recent_trips',
  'show_followers',
] as const;
export type ShowFlag = (typeof SHOW_FLAGS)[number];

export const myProfileSchema = z.object({
  handle: z.string(),
  listed: z.boolean(),
  bio: z.string(),
  regions: z.array(regionSchema),
  showcase: z.array(z.string()),
  settings: z.object({
    show_bio: z.boolean(),
    show_regions: z.boolean(),
    show_showcase: z.boolean(),
    show_recent_trips: z.boolean(),
    show_followers: z.boolean(),
    who_can_follow: z.enum(FOLLOW_POLICIES),
    who_can_friend: z.enum(FOLLOW_POLICIES).default('everyone'),
  }),
});
export type MyProfile = z.infer<typeof myProfileSchema>;

export const myProfileKey = ['community', 'my-profile'] as const;

export function fetchMyProfile(signal?: AbortSignal) {
  return apiFetch('/api/v1/community/me/profile', { schema: myProfileSchema, signal });
}

export interface MyProfilePatch {
  bio?: string;
  region_ids?: string[];
  showcase?: string[];
  show_bio?: boolean;
  show_regions?: boolean;
  show_showcase?: boolean;
  show_recent_trips?: boolean;
  show_followers?: boolean;
  who_can_follow?: FollowPolicy;
  who_can_friend?: FollowPolicy;
}

export function patchMyProfile(patch: MyProfilePatch) {
  return apiFetch('/api/v1/community/me/profile', {
    method: 'PATCH',
    body: patch,
    schema: myProfileSchema,
  });
}

export const blockedSchema = z.object({
  items: z.array(z.object({ user: authorSchema, since: z.string() })),
});
export const blockedKey = ['community', 'blocks'] as const;

export function fetchBlocked(signal?: AbortSignal) {
  return apiFetch('/api/v1/community/blocks', { schema: blockedSchema, signal });
}

const optInSchema = z.object({ enabled: z.boolean() });
export const memberOptInKey = ['community', 'member-opt-in'] as const;

export function fetchMemberOptIn(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/member-opt-in', { schema: optInSchema, signal });
}

export function setMemberOptIn(enabled: boolean) {
  return apiFetch('/api/v1/me/member-opt-in', {
    method: 'PUT',
    body: { enabled },
    schema: optInSchema,
  });
}

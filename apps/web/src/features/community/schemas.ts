import { z } from 'zod';

export const MAX_POST_TEXT = 2000;
export const MAX_COMMENT_TEXT = 1000;
export const MAX_POST_PHOTOS = 10;
export const MAX_PHOTO_TEXT = 300;

export const REACTION_KINDS = ['walk', 'peak', 'forest', 'heart'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const FEED_SCOPES = ['following', 'for_you', 'nearby'] as const;
export type FeedScope = (typeof FEED_SCOPES)[number];

export const POST_TYPES = ['activity', 'trail', 'photo', 'question', 'conditions'] as const;
export type PostType = (typeof POST_TYPES)[number];

export const VISIBILITIES = ['public', 'followers', 'group'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

const urlsSchema = z.object({
  thumb_400: z.string(),
  medium_1024: z.string(),
  large_2048: z.string(),
});

export const authorSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  avatar: z.string().nullable().optional(),
});
export type Author = z.infer<typeof authorSchema>;

export const placeSchema = z.object({
  kind: z.enum(['trail', 'peak', 'hut']),
  id: z.string(),
  name: z.string().nullable(),
});
export type Place = z.infer<typeof placeSchema>;

export const postPhotoSchema = z.object({
  id: z.string(),
  status: z.enum(['processing', 'visible', 'pending_review', 'rejected']),
  urls: urlsSchema.nullable(),
  caption: z.string().nullable(),
  alt_text: z.string().nullable(),
  place: placeSchema.nullable(),
  created_at: z.string(),
});
export type PostPhoto = z.infer<typeof postPhotoSchema>;

const refSchema = z.object({
  kind: z.enum(['trail', 'activity', 'peak', 'hut', 'photo']),
  id: z.string(),
  name: z.string().nullable(),
  slug: z.string().nullable().optional(),
  thumb_url: z.string().nullable().optional(),
});
export type PostRef = z.infer<typeof refSchema>;

const shareSchema = z.object({
  show_map: z.boolean(),
  show_stats: z.boolean(),
  show_photos: z.boolean(),
  day: z.string().nullable(),
  stats: z
    .object({
      distance_m: z.number().nullable(),
      ascent_m: z.number().nullable(),
      moving_time_s: z.number().nullable(),
    })
    .nullable(),
  route: z.array(z.array(z.number())).nullable(),
  route_visible_at: z.string().nullable(),
  photo_urls: z.array(z.string()),
});
export type PostShare = z.infer<typeof shareSchema>;

export const reactionCountsSchema = z.record(z.string(), z.number());

export const postSchema = z.object({
  id: z.string(),
  type: z.enum(POST_TYPES),
  author: authorSchema,
  text: z.string(),
  ref: refSchema.nullable(),
  visibility: z.enum(VISIBILITIES),
  share: shareSchema.nullable(),
  photos: z.array(postPhotoSchema).default([]),
  status: z.enum(['visible', 'hidden']),
  reaction_counts: reactionCountsSchema,
  my_reaction: z.enum(REACTION_KINDS).nullable(),
  comment_count: z.number(),
  saved: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Post = z.infer<typeof postSchema>;

export const postPageSchema = z.object({
  items: z.array(postSchema),
  next_cursor: z.string().nullable(),
  personalized: z.boolean().nullable().optional(),
});
export type PostPage = z.infer<typeof postPageSchema>;

export const commentSchema = z.object({
  id: z.string(),
  post_id: z.string(),
  parent_id: z.string().nullable(),
  author: authorSchema,
  text: z.string(),
  status: z.enum(['visible', 'hidden']),
  reaction_counts: reactionCountsSchema,
  my_reaction: z.enum(REACTION_KINDS).nullable(),
  created_at: z.string(),
});
export type Comment = z.infer<typeof commentSchema>;

export const commentPageSchema = z.object({
  items: z.array(commentSchema),
  next_cursor: z.string().nullable(),
});
export type CommentPageData = z.infer<typeof commentPageSchema>;

export const reactionOutSchema = z.object({
  kind: z.enum(REACTION_KINDS).nullable(),
  reaction_counts: reactionCountsSchema,
});
export type ReactionOut = z.infer<typeof reactionOutSchema>;

export const saveOutSchema = z.object({ post_id: z.string(), saved: z.boolean() });

export const photoUploadSchema = z.object({
  upload_id: z.string(),
  upload_url: z.string(),
  expires_at: z.string(),
});

export const gridPhotoSchema = z.object({
  id: z.string(),
  post_id: z.string(),
  urls: urlsSchema,
  caption: z.string().nullable(),
  alt_text: z.string().nullable(),
  place: placeSchema.nullable(),
  author: authorSchema,
  created_at: z.string(),
});
export type GridPhoto = z.infer<typeof gridPhotoSchema>;

export const gridPageSchema = z.object({
  items: z.array(gridPhotoSchema),
  next_cursor: z.string().nullable(),
});

export const activitySummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  started_at: z.string(),
  distance_m: z.number().nullable().optional(),
  moving_time_s: z.number().nullable().optional(),
  ascent_m: z.number().nullable().optional(),
});
export type ActivitySummary = z.infer<typeof activitySummarySchema>;

export const activityPageSchema = z.object({
  items: z.array(activitySummarySchema),
  next_cursor: z.string().nullable().optional(),
});

export const emptySchema = z.unknown();

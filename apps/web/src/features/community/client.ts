import type { InfiniteData, QueryClient } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/lib/api';

import {
  activityPageSchema,
  commentPageSchema,
  commentSchema,
  emptySchema,
  type FeedScope,
  gridPageSchema,
  photoUploadSchema,
  type Post,
  postPageSchema,
  type PostPage,
  postSchema,
  type ReactionKind,
  reactionOutSchema,
  saveOutSchema,
} from './schemas';

const BASE = '/api/v1/community';
export const PAGE_LIMIT = 20;

export const communityKey = ['community'] as const;
export const feedKey = (scope: FeedScope, countyId: string | null) =>
  ['community', 'feed', scope, countyId] as const;
export const postKey = (id: string) => ['community', 'post', id] as const;
export const commentsKey = (id: string) => ['community', 'comments', id] as const;
export const gridKey = (filter: GridFilter) => ['community', 'grid', filter] as const;

const enc = encodeURIComponent;

function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const fetchFeed = (
  scope: FeedScope,
  countyId: string | null,
  cursor: string | null,
  signal?: AbortSignal,
) =>
  apiFetch(
    `${BASE}/feed${query({ scope, county_id: scope === 'nearby' ? countyId : null, cursor, limit: PAGE_LIMIT })}`,
    { schema: postPageSchema, signal },
  );

export const fetchPost = (id: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/posts/${enc(id)}`, { schema: postSchema, signal });

export const deletePost = (id: string) =>
  apiFetch(`${BASE}/posts/${enc(id)}`, { method: 'DELETE', schema: emptySchema });

export const reactToPost = (id: string, kind: ReactionKind | null) =>
  kind
    ? apiFetch(`${BASE}/posts/${enc(id)}/reaction`, {
        method: 'PUT',
        body: { kind },
        schema: reactionOutSchema,
      })
    : apiFetch(`${BASE}/posts/${enc(id)}/reaction`, {
        method: 'DELETE',
        schema: reactionOutSchema,
      });

export const reactToComment = (id: string, kind: ReactionKind | null) =>
  kind
    ? apiFetch(`${BASE}/comments/${enc(id)}/reaction`, {
        method: 'PUT',
        body: { kind },
        schema: reactionOutSchema,
      })
    : apiFetch(`${BASE}/comments/${enc(id)}/reaction`, {
        method: 'DELETE',
        schema: reactionOutSchema,
      });

export const setSaved = (id: string, saved: boolean) =>
  apiFetch(`${BASE}/posts/${enc(id)}/save`, {
    method: saved ? 'PUT' : 'DELETE',
    schema: saveOutSchema,
  });

export const fetchComments = (id: string, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(`${BASE}/posts/${enc(id)}/comments${query({ cursor, limit: PAGE_LIMIT })}`, {
    schema: commentPageSchema,
    signal,
  });

export const createComment = (id: string, text: string, parentId: string | null) =>
  apiFetch(`${BASE}/posts/${enc(id)}/comments`, {
    method: 'POST',
    body: { text, parent_id: parentId },
    schema: commentSchema,
  });

export const deleteComment = (postId: string, commentId: string) =>
  apiFetch(`${BASE}/posts/${enc(postId)}/comments/${enc(commentId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

export interface PostPhotoBody {
  upload_id: string;
  caption: string | null;
  alt_text: string | null;
  place: { kind: 'trail' | 'peak' | 'hut'; id: string } | null;
  own_content: true;
}

export interface CreatePostBody {
  type: 'trail' | 'question' | 'conditions' | 'activity';
  text: string;
  ref: { kind: 'trail' | 'peak' | 'hut' | 'activity'; id: string } | null;
  visibility: 'public' | 'followers';
  share?: {
    show_map: boolean;
    show_stats: boolean;
    show_photos: boolean;
    photo_ids: string[];
  };
  photos: PostPhotoBody[];
}

export const createPost = (body: CreatePostBody) =>
  apiFetch(`${BASE}/posts`, { method: 'POST', body, schema: postSchema });

export const requestPhotoUpload = (file: { type: string; size: number }) =>
  apiFetch(`${BASE}/photo-uploads`, {
    method: 'POST',
    body: { content_type: file.type, size_bytes: file.size },
    schema: photoUploadSchema,
  });

export type GridFilter =
  | { userId: string }
  | { place: { kind: 'trail' | 'peak' | 'hut'; id: string } };

export const fetchGrid = (filter: GridFilter, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(
    `${BASE}/photos${query({
      user_id: 'userId' in filter ? filter.userId : null,
      place_kind: 'place' in filter ? filter.place.kind : null,
      place_id: 'place' in filter ? filter.place.id : null,
      cursor,
      limit: 30,
    })}`,
    { schema: gridPageSchema, signal },
  );

export const fetchMyActivities = (signal?: AbortSignal) =>
  apiFetch(`/api/v1/activities${query({ limit: 20 })}`, { schema: activityPageSchema, signal });

/** Applies `change` to the post with `id` in every cached feed, post page and saved list. */
export function patchPost(client: QueryClient, id: string, change: (post: Post) => Post): void {
  for (const [key, data] of client.getQueriesData<InfiniteData<PostPage> | Post>({
    queryKey: communityKey,
  })) {
    if (!data) continue;
    if ('pages' in data) {
      client.setQueryData<InfiniteData<PostPage>>(key, {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.map((post) => (post.id === id ? change(post) : post)),
        })),
      });
    } else if ('author' in data && data.id === id) {
      client.setQueryData<Post>(key, change(data));
    }
  }
}

/** The message key under `errors.*` for a failed request; never a made-up success. */
export function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    // A failed upload to the storage URL must not read as "not found" (its status can be 404).
    if (error.code === 'upload_failed' || error.code === 'network_error') return error.code;
    if (error.status === 401) return 'unauthorized';
    if (error.status === 429) return 'rate_limited';
    if (error.status === 413) return 'file_too_large';
    if (error.status === 415) return 'unsupported_media_type';
    if (error.status === 404) return 'not_found';
    const known = [
      'email_not_verified',
      'rate_limited',
      'file_too_large',
      'unsupported_media_type',
      'too_many_photos',
      'photo_rejected',
      'upload_not_found',
      'upload_failed',
      'network_error',
      'validation_error',
      'forbidden',
      'not_shareable',
    ];
    if (known.includes(error.code)) return error.code;
  }
  return 'generic';
}

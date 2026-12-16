import { useQuery } from '@tanstack/react-query';

import { fetchComments } from './client';
import type { Comment, Post } from './schemas';

/** Not under `commentsKey`: the page of comments there is an infinite query with another shape. */
export const commentsPreviewKey = (postId: string) =>
  ['community', 'comments-preview', postId] as const;

/** The first page of comments of a post, for the card in the feed. Only when it has comments. */
export function useCommentsPreview(post: Post, enabled: boolean) {
  return useQuery({
    queryKey: commentsPreviewKey(post.id),
    queryFn: ({ signal }) => fetchComments(post.id, null, signal),
    enabled: enabled && post.comment_count > 0,
  });
}

/**
 * Up to two visible comments to show under the post. Comments come oldest first: when the first
 * page is not all of them, the newest are not loaded, so the first two are shown instead of
 * pretending they are the latest.
 */
export function previewComments(items: Comment[], complete: boolean): Comment[] {
  const visible = items.filter((c) => c.parent_id === null && c.status === 'visible');
  return complete ? visible.slice(-2) : visible.slice(0, 2);
}

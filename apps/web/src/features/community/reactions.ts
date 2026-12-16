import { useMutation, useQueryClient } from '@tanstack/react-query';

import { patchPost, reactToPost, setSaved } from './client';
import type { Post, ReactionKind } from './schemas';

/** What the counts look like once `from` (the person's reaction) turns into `to`. */
export function applyReaction(
  counts: Record<string, number>,
  from: ReactionKind | null,
  to: ReactionKind | null,
): Record<string, number> {
  const next = { ...counts };
  if (from) next[from] = Math.max(0, (next[from] ?? 0) - 1);
  if (to) next[to] = (next[to] ?? 0) + 1;
  return next;
}

export function totalReactions(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

/** Reacting to a post: the counts come back from the API, nothing is changed before it answers. */
export function usePostReaction(post: Post) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (kind: ReactionKind | null) => reactToPost(post.id, kind),
    onSuccess: (result) =>
      patchPost(client, post.id, (old) => ({
        ...old,
        my_reaction: result.kind,
        reaction_counts: result.reaction_counts,
      })),
  });
}

export function usePostSave(post: Post) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (saved: boolean) => setSaved(post.id, saved),
    onSuccess: (result) => patchPost(client, post.id, (old) => ({ ...old, saved: result.saved })),
  });
}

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

/**
 * Reacting to a post. The card changes at once; the counts of the API take its place when it
 * answers. If the API refuses, the card goes back to how it was and `error` says why.
 */
export function usePostReaction(post: Post) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (kind: ReactionKind | null) => reactToPost(post.id, kind),
    onMutate: (kind) => {
      const before = { my_reaction: post.my_reaction, reaction_counts: post.reaction_counts };
      patchPost(client, post.id, (old) => ({
        ...old,
        my_reaction: kind,
        reaction_counts: applyReaction(old.reaction_counts, old.my_reaction, kind),
      }));
      return before;
    },
    onError: (_error, _kind, before) => {
      if (before) patchPost(client, post.id, (old) => ({ ...old, ...before }));
    },
    onSuccess: (result) =>
      patchPost(client, post.id, (old) => ({
        ...old,
        my_reaction: result.kind,
        reaction_counts: result.reaction_counts,
      })),
  });
}

/** Saving a post: seen at once, taken back if the API refuses. */
export function usePostSave(post: Post) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (saved: boolean) => setSaved(post.id, saved),
    onMutate: (saved) => {
      patchPost(client, post.id, (old) => ({ ...old, saved }));
      return { saved: post.saved };
    },
    onError: (_error, _saved, before) => {
      if (before) patchPost(client, post.id, (old) => ({ ...old, saved: before.saved }));
    },
    onSuccess: (result) => patchPost(client, post.id, (old) => ({ ...old, saved: result.saved })),
  });
}

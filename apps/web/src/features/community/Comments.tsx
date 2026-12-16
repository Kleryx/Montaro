'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';

import {
  commentsKey,
  createComment,
  deleteComment,
  errorKey,
  fetchComments,
  patchPost,
  reactToComment,
} from './client';
import { commentsPreviewKey } from './commentsPreview';
import { ReactionBar } from './ReactionBar';
import { type Comment, type CommentPageData, MAX_COMMENT_TEXT, type Post } from './schemas';
import { Avatar, When } from './shared';

function CommentItem({
  comment,
  post,
  userId,
  onReply,
  replying,
}: {
  comment: Comment;
  post: Post;
  userId: string;
  onReply: (() => void) | null;
  replying: boolean;
}) {
  const t = useTranslations('community');
  const client = useQueryClient();
  const react = useMutation({
    mutationFn: (kind: Comment['my_reaction']) => reactToComment(comment.id, kind),
    onSuccess: (result) => {
      client.setQueryData<{ pages: CommentPageData[]; pageParams: unknown[] }>(
        commentsKey(post.id),
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === comment.id
                  ? { ...item, my_reaction: result.kind, reaction_counts: result.reaction_counts }
                  : item,
              ),
            })),
          },
      );
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteComment(post.id, comment.id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: commentsKey(post.id) });
      void client.invalidateQueries({ queryKey: commentsPreviewKey(post.id) });
      patchPost(client, post.id, (old) => ({
        ...old,
        comment_count: Math.max(0, old.comment_count - 1),
      }));
    },
  });
  const error = react.error ?? remove.error;
  return (
    <div className="community-rise flex gap-3">
      <Avatar author={comment.author} size={32} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="w-fit max-w-full rounded-2xl rounded-tl-md bg-surface-muted px-3.5 py-2">
          <p className="text-sm font-semibold">{comment.author.display_name}</p>
          {comment.status === 'hidden' ? (
            <p className="text-sm text-text-muted italic">{t('comments.hidden')}</p>
          ) : (
            <p className="text-sm break-words whitespace-pre-wrap">{comment.text}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-text-muted">
          <When iso={comment.created_at} />
          <ReactionBar
            compact
            counts={comment.reaction_counts}
            mine={comment.my_reaction}
            pending={react.isPending}
            onChange={(kind) => react.mutate(kind)}
          />
          {onReply ? (
            <button
              type="button"
              onClick={onReply}
              aria-pressed={replying}
              className="mt-press min-h-11 rounded-full px-2 font-medium hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              {t('comments.reply')}
            </button>
          ) : null}
          {comment.author.id === userId ? (
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(t('comments.confirmDelete'))) remove.mutate();
              }}
              className="min-h-11 px-2 font-medium hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              {t('comments.delete')}
            </button>
          ) : (
            <FlagButton target={{ type: 'comment', id: comment.id }} />
          )}
        </div>
        {error ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t(`errors.${errorKey(error)}`)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Writes a comment, or a reply when `parent` is set. The list changes only after the API accepts it. */
function CommentForm({
  post,
  parent,
  onDone,
}: {
  post: Post;
  parent: Comment | null;
  onDone: () => void;
}) {
  const t = useTranslations('community');
  const client = useQueryClient();
  const id = useId();
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () => createComment(post.id, text.trim(), parent?.id ?? null),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: commentsKey(post.id) });
      void client.invalidateQueries({ queryKey: commentsPreviewKey(post.id) });
      patchPost(client, post.id, (old) => ({ ...old, comment_count: old.comment_count + 1 }));
      onDone();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (text.trim() && !send.isPending) send.mutate();
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {parent
          ? t('comments.replyTo', { name: parent.author.display_name })
          : t('comments.write')}
      </label>
      <textarea
        id={id}
        value={text}
        rows={parent ? 2 : 3}
        maxLength={MAX_COMMENT_TEXT}
        disabled={send.isPending}
        onChange={(event) => setText(event.target.value)}
        className="mt-ease w-full rounded-control border-[1.5px] border-border-strong bg-surface p-3 text-base text-text hover:border-text-muted focus-visible:outline-2 focus-visible:outline-focus"
      />
      {send.error ? (
        <p role="alert" className="text-sm font-medium text-critical-text">
          {t('comments.sendFailed')} {t(`errors.${errorKey(send.error)}`)}
        </p>
      ) : null}
      <div className="flex gap-2 self-end">
        {parent ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            {t('comments.cancel')}
          </Button>
        ) : null}
        <Button
          type="submit"
          disabled={!text.trim() || send.isPending}
          icon={
            send.isPending ? (
              <svg
                viewBox="0 0 24 24"
                className="size-5 motion-safe:animate-spin"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              >
                <path d="M12 3a9 9 0 1 0 9 9" />
              </svg>
            ) : undefined
          }
        >
          {send.isPending ? t('comments.sending') : t('comments.send')}
        </Button>
      </div>
    </form>
  );
}

/** The comments of a post, with the replies under their comment. */
export function Comments({ post, userId }: { post: Post; userId: string }) {
  const t = useTranslations('community');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const query = useInfiniteQuery({
    queryKey: commentsKey(post.id),
    queryFn: ({ pageParam, signal }) => fetchComments(post.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });

  let body;
  if (query.isPending) {
    body = <Skeleton className="h-24" label={t('comments.loading')} />;
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <Callout variant="critical" title={t('comments.loadFailed')}>
          {t(`errors.${errorKey(query.error)}`)}
        </Callout>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('feed.retry')}
        </Button>
      </div>
    );
  } else {
    const all = query.data.pages.flatMap((page) => page.items);
    const ids = new Set(all.map((c) => c.id));
    // A reply whose comment is on a page not loaded yet is shown on its own, not lost.
    const top = all.filter((c) => c.parent_id === null || !ids.has(c.parent_id));
    const repliesOf = (commentId: string) => all.filter((c) => c.parent_id === commentId);
    body =
      all.length === 0 ? (
        <p className="text-sm text-text-muted">{t('comments.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {top.map((comment) => (
            <li key={comment.id} className="flex flex-col gap-3">
              <CommentItem
                comment={comment}
                post={post}
                userId={userId}
                replying={replyTo?.id === comment.id}
                onReply={() => setReplyTo(replyTo?.id === comment.id ? null : comment)}
              />
              {repliesOf(comment.id).length > 0 ? (
                <ul className="ml-6 flex flex-col gap-3 border-l-2 border-border pl-3">
                  {repliesOf(comment.id).map((reply) => (
                    <li key={reply.id}>
                      <CommentItem
                        comment={reply}
                        post={post}
                        userId={userId}
                        replying={false}
                        onReply={null}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              {replyTo?.id === comment.id ? (
                <div className="community-rise ml-6">
                  <CommentForm post={post} parent={comment} onDone={() => setReplyTo(null)} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      );
  }

  return (
    <section aria-labelledby="comments-title" className="flex flex-col gap-4 px-4 sm:px-0">
      <h2 id="comments-title" className="text-lg font-semibold">
        {t('comments.title', { count: post.comment_count })}
      </h2>
      <CommentForm post={post} parent={null} onDone={() => undefined} />
      {body}
      {query.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('feed.loadingMore') : t('comments.more')}
        </Button>
      ) : null}
    </section>
  );
}

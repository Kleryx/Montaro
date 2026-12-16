'use client';

import { Skeleton } from '@montaro/ui';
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
import { applyReaction } from './reactions';
import { type Comment, type CommentPageData, MAX_COMMENT_TEXT, type Post } from './schemas';
import { Avatar, When } from './shared';
import {
  Button,
  cardClass,
  ConfirmDialog,
  fieldClass,
  Icon,
  LoadError,
  QuietNote,
  SectionTitle,
} from './ui';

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
  function patchComment(change: (old: Comment) => Comment) {
    client.setQueryData<{ pages: CommentPageData[]; pageParams: unknown[] }>(
      commentsKey(post.id),
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) => (item.id === comment.id ? change(item) : item)),
          })),
        },
    );
  }
  // Seen at once, like the reaction to a post; taken back if the API refuses.
  const react = useMutation({
    mutationFn: (kind: Comment['my_reaction']) => reactToComment(comment.id, kind),
    onMutate: (kind) => {
      const before = { my_reaction: comment.my_reaction, reaction_counts: comment.reaction_counts };
      patchComment((old) => ({
        ...old,
        my_reaction: kind,
        reaction_counts: applyReaction(old.reaction_counts, old.my_reaction, kind),
      }));
      return before;
    },
    onError: (_error, _kind, before) => {
      if (before) patchComment((old) => ({ ...old, ...before }));
    },
    onSuccess: (result) =>
      patchComment((old) => ({
        ...old,
        my_reaction: result.kind,
        reaction_counts: result.reaction_counts,
      })),
  });
  const remove = useMutation({
    mutationFn: () => deleteComment(post.id, comment.id),
    onSuccess: () => {
      setConfirming(false);
      void client.invalidateQueries({ queryKey: commentsKey(post.id) });
      void client.invalidateQueries({ queryKey: commentsPreviewKey(post.id) });
      patchPost(client, post.id, (old) => ({
        ...old,
        comment_count: Math.max(0, old.comment_count - 1),
      }));
    },
  });
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="community-rise flex gap-3">
      <Avatar author={comment.author} size={36} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="community-inset w-fit max-w-full !rounded-tl-md px-3.5 py-2.5">
          <p className="text-sm font-semibold">{comment.author.display_name}</p>
          {comment.status === 'hidden' ? (
            <p className="text-sm text-text-muted italic">{t('comments.hidden')}</p>
          ) : (
            <p className="text-[0.9375rem] break-words whitespace-pre-wrap">{comment.text}</p>
          )}
        </div>
        <div className="community-quiet flex flex-wrap items-center gap-x-1 pl-1 text-xs text-text-muted">
          <When iso={comment.created_at} />
          <ReactionBar
            compact
            counts={comment.reaction_counts}
            mine={comment.my_reaction}
            pending={react.isPending}
            onChange={(kind) => react.mutate(kind)}
          />
          {onReply ? (
            <Button
              variant="ghost"
              size="sm"
              icon={<Icon name="reply" />}
              onClick={onReply}
              aria-pressed={replying}
            >
              {t('comments.reply')}
            </Button>
          ) : null}
          {comment.author.id === userId ? (
            <Button
              variant="ghost"
              size="sm"
              icon={<Icon name="trash" />}
              onClick={() => {
                remove.reset();
                setConfirming(true);
              }}
            >
              {t('comments.delete')}
            </Button>
          ) : (
            <FlagButton target={{ type: 'comment', id: comment.id }} />
          )}
        </div>
        {react.error ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t(`errors.${errorKey(react.error)}`)}
          </p>
        ) : null}
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={t('comments.confirmDelete')}
          text={t('comments.confirmDeleteText')}
          confirm={t('comments.delete')}
          cancel={t('comments.cancel')}
          pending={remove.isPending}
          error={remove.error ? t(`errors.${errorKey(remove.error)}`) : null}
          onConfirm={() => remove.mutate()}
        />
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
      <label htmlFor={id} className="text-sm font-semibold">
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
        className={fieldClass}
      />
      {send.error ? (
        <p role="alert" className="text-sm font-medium text-critical-text">
          {t('comments.sendFailed')} {t(`errors.${errorKey(send.error)}`)}
        </p>
      ) : null}
      <div className="flex gap-2 self-end">
        {parent ? (
          <Button
            type="button"
            variant="ghost"
            icon={<Icon name="close" className="size-[18px]" />}
            onClick={onDone}
          >
            {t('comments.cancel')}
          </Button>
        ) : null}
        <Button
          type="submit"
          icon={<Icon name="send" className="size-[18px]" />}
          loading={send.isPending}
          disabled={!text.trim()}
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
      <LoadError
        title={t('comments.loadFailed')}
        text={t(`errors.${errorKey(query.error)}`)}
        retry={t('feed.retry')}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    const all = query.data.pages.flatMap((page) => page.items);
    const ids = new Set(all.map((c) => c.id));
    // A reply whose comment is on a page not loaded yet is shown on its own, not lost.
    const top = all.filter((c) => c.parent_id === null || !ids.has(c.parent_id));
    const repliesOf = (commentId: string) => all.filter((c) => c.parent_id === commentId);
    body =
      all.length === 0 ? (
        <QuietNote icon="chat">{t('comments.empty')}</QuietNote>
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
                <ul className="ml-4 flex flex-col gap-3 border-l-2 border-border pl-4 sm:ml-5">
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
    <section aria-labelledby="comments-title" className={`${cardClass} flex flex-col gap-5 p-4 sm:p-5`}>
      <SectionTitle id="comments-title" icon="chat" tone="chat">
        {t('comments.title', { count: post.comment_count })}
      </SectionTitle>
      <CommentForm post={post} parent={null} onDone={() => undefined} />
      {body}
      {query.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-start"
          icon={<Icon name="down" className="size-[18px]" />}
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('feed.loadingMore') : t('comments.more')}
        </Button>
      ) : null}
    </section>
  );
}

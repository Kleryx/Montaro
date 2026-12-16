'use client';

import { Button, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';

import { CommunityGate } from '../CommunityPage';
import { RulesGate } from '../safety/RulesGate';
import { Avatar, When } from '../shared';
import {
  clubKey,
  createTopicComment,
  deleteTopic,
  deleteTopicComment,
  fetchClub,
  fetchTopic,
  fetchTopicComments,
  MAX_TOPIC_COMMENT,
  patchTopic,
  topicCommentsKey,
  topicKey,
  topicsKey,
} from './api';
import { ClubError, isStaff, MoreButton, TEXTAREA_CLASS } from './shared';

function CommentForm({ id, topicId }: { id: string; topicId: string }) {
  const t = useTranslations('community-clubs');
  const client = useQueryClient();
  const [text, setText] = useState('');
  const fieldId = useId();
  const send = useMutation({
    mutationFn: () => createTopicComment(id, topicId, text.trim()),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: topicCommentsKey(id, topicId) });
      void client.invalidateQueries({ queryKey: topicKey(id, topicId) });
    },
  });
  return (
    <RulesGate>
      {(request) => (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (text.trim() && !send.isPending) request(() => send.mutate());
          }}
        >
          <label htmlFor={fieldId} className="text-sm font-medium">
            {t('topic.write')}
          </label>
          <textarea
            id={fieldId}
            rows={3}
            maxLength={MAX_TOPIC_COMMENT}
            value={text}
            disabled={send.isPending}
            onChange={(event) => setText(event.target.value)}
            className={TEXTAREA_CLASS}
          />
          {send.isError ? <ClubError error={send.error} title={t('topic.sendFailed')} /> : null}
          <Button type="submit" className="self-end" disabled={!text.trim() || send.isPending}>
            {send.isPending ? t('topic.sending') : t('topic.send')}
          </Button>
        </form>
      )}
    </RulesGate>
  );
}

function Comments({ id, topicId, userId, staff }: { id: string; topicId: string; userId: string; staff: boolean }) {
  const t = useTranslations('community-clubs');
  const client = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: topicCommentsKey(id, topicId),
    queryFn: ({ pageParam, signal }) => fetchTopicComments(id, topicId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const remove = useMutation({
    mutationFn: (commentId: string) => deleteTopicComment(id, topicId, commentId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: topicCommentsKey(id, topicId) });
      void client.invalidateQueries({ queryKey: topicKey(id, topicId) });
    },
  });
  if (query.isPending) return <Skeleton className="h-20" label={t('loading')} />;
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={query.error} title={t('topic.loadFailed')} />
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  const items = query.data.pages.flatMap((page) => page.items);
  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? <p className="text-text-muted">{t('topic.noComments')}</p> : null}
      <ul className="flex flex-col gap-3">
        {items.map((comment) => (
          <li key={comment.id} className="flex gap-3">
            <Avatar author={comment.author} size={32} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-sm">
                <strong>{comment.author.display_name || t('unknown')}</strong>{' '}
                <span className="text-text-muted">
                  <When iso={comment.created_at} />
                </span>
              </p>
              <p className="whitespace-pre-line break-words">{comment.text}</p>
              {comment.author.id === userId || staff ? (
                <Button
                  variant="ghost"
                  className="self-start"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(comment.id)}
                >
                  {t('topic.deleteComment')}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {remove.isError ? <ClubError error={remove.error} title={t('topic.deleteFailed')} /> : null}
      <MoreButton
        hasNext={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onMore={() => void query.fetchNextPage()}
      />
    </div>
  );
}

function Body({ id, topicId, userId }: { id: string; topicId: string; userId: string }) {
  const t = useTranslations('community-clubs');
  const router = useRouter();
  const client = useQueryClient();
  const club = useQuery({ queryKey: clubKey(id), queryFn: ({ signal }) => fetchClub(id, signal) });
  const topic = useQuery({
    queryKey: topicKey(id, topicId),
    queryFn: ({ signal }) => fetchTopic(id, topicId, signal),
  });
  const change = useMutation({
    mutationFn: (body: { pinned?: boolean; locked?: boolean }) => patchTopic(id, topicId, body),
    onSuccess: (next) => {
      client.setQueryData(topicKey(id, topicId), next);
      void client.invalidateQueries({ queryKey: topicsKey(id) });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteTopic(id, topicId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: topicsKey(id) });
      router.push(`/community/clubs/${id}`);
    },
  });

  if (topic.isPending || club.isPending) return <Skeleton className="h-40" label={t('loading')} />;
  if (topic.isError || club.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={topic.error ?? club.error} title={t('topic.loadFailed')} />
        <Link href={`/community/clubs/${encodeURIComponent(id)}`} className="font-semibold text-brand underline">
          {t('topic.back')}
        </Link>
      </div>
    );
  }
  const staff = isStaff(club.data.my_role);
  const data = topic.data;
  return (
    <article className="flex flex-col gap-4">
      <Link href={`/community/clubs/${encodeURIComponent(id)}`} className="text-sm font-semibold text-brand underline">
        {t('topic.back')} · {club.data.name}
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{data.title}</h1>
        <p className="flex items-center gap-2 text-sm text-text-muted">
          <Avatar author={data.author} size={24} />
          {data.author.display_name || t('unknown')} · <When iso={data.created_at} />
        </p>
        {data.text ? <p className="whitespace-pre-line break-words">{data.text}</p> : null}
        {data.locked ? <p className="font-semibold">{t('topic.lockedNote')}</p> : null}
      </div>
      {staff || data.author.id === userId ? (
        <div className="flex flex-wrap gap-2">
          {staff ? (
            <>
              <Button variant="secondary" disabled={change.isPending} onClick={() => change.mutate({ pinned: !data.pinned })}>
                {data.pinned ? t('topic.unpin') : t('topic.pin')}
              </Button>
              <Button variant="secondary" disabled={change.isPending} onClick={() => change.mutate({ locked: !data.locked })}>
                {data.locked ? t('topic.unlock') : t('topic.lock')}
              </Button>
            </>
          ) : null}
          <Button variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {t('topic.delete')}
          </Button>
        </div>
      ) : null}
      {change.isError ? <ClubError error={change.error} title={t('topic.changeFailed')} /> : null}
      {remove.isError ? <ClubError error={remove.error} title={t('topic.deleteFailed')} /> : null}
      <section aria-labelledby="topic-comments" className="flex flex-col gap-4">
        <h2 id="topic-comments" className="text-lg font-semibold">
          {t('forum.comments', { count: data.comment_count })}
        </h2>
        {data.locked ? null : <CommentForm id={id} topicId={topicId} />}
        <Comments id={id} topicId={topicId} userId={userId} staff={staff} />
      </section>
    </article>
  );
}

/** `/community/clubs/<id>/topics/<topic>`: one forum topic with its comments. */
export function TopicPage({ id, topicId }: { id: string; topicId: string }) {
  return (
    <CommunityGate next={`/community/clubs/${id}/topics/${topicId}`}>
      {(userId) => (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
          <Body id={id} topicId={topicId} userId={userId} />
        </div>
      )}
    </CommunityGate>
  );
}

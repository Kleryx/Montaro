'use client';

import { Button, EmptyState, Input, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { RulesGate } from '../safety/RulesGate';
import { When } from '../shared';
import {
  type Club,
  createTopic,
  fetchTopics,
  MAX_TOPIC_TEXT,
  MAX_TOPIC_TITLE,
  topicsKey,
} from './api';
import { ClubError, MoreButton, TEXTAREA_CLASS } from './shared';

function NewTopic({ club, onDone }: { club: Club; onDone: () => void }) {
  const t = useTranslations('community-clubs');
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const textId = useId();
  const create = useMutation({
    mutationFn: () => createTopic(club.id, { title: title.trim(), text: text.trim() }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: topicsKey(club.id) });
      setTitle('');
      setText('');
      onDone();
    },
  });
  return (
    <RulesGate>
      {(request) => (
        <form
          className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (title.trim() && !create.isPending) request(() => create.mutate());
          }}
        >
          <Input
            label={t('forum.topicTitle')}
            value={title}
            maxLength={MAX_TOPIC_TITLE}
            required
            onChange={(event) => setTitle(event.target.value)}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor={textId} className="text-sm font-medium">
              {t('forum.topicText')}
            </label>
            <textarea
              id={textId}
              rows={4}
              maxLength={MAX_TOPIC_TEXT}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className={TEXTAREA_CLASS}
            />
          </div>
          {create.isError ? <ClubError error={create.error} title={t('forum.createFailed')} /> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onDone}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={!title.trim() || create.isPending}>
              {create.isPending ? t('forum.creating') : t('forum.create')}
            </Button>
          </div>
        </form>
      )}
    </RulesGate>
  );
}

/** The forum of a club: pinned topics first, then the latest activity. */
export function Forum({ club }: { club: Club }) {
  const t = useTranslations('community-clubs');
  const [writing, setWriting] = useState(false);
  const query = useInfiniteQuery({
    queryKey: topicsKey(club.id),
    queryFn: ({ pageParam, signal }) => fetchTopics(club.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  let body;
  if (query.isPending) {
    body = <Skeleton className="h-32" label={t('loading')} />;
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={query.error} title={t('forum.loadFailed')} />
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  } else {
    const items = query.data.pages.flatMap((page) => page.items);
    body =
      items.length === 0 ? (
        <EmptyState title={t('forum.empty.title')} description={t('forum.empty.text')} />
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-2">
            {items.map((topic) => (
              <li key={topic.id}>
                <Link
                  href={`/community/clubs/${encodeURIComponent(club.id)}/topics/${encodeURIComponent(topic.id)}`}
                  className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3 hover:bg-surface-muted"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    {topic.pinned ? (
                      <span className="rounded-full bg-accent px-2 text-xs text-on-accent">
                        {t('forum.pinned')}
                      </span>
                    ) : null}
                    {topic.locked ? (
                      <span className="rounded-full border border-border-strong px-2 text-xs">
                        {t('forum.locked')}
                      </span>
                    ) : null}
                    <span className="font-semibold">{topic.title}</span>
                  </span>
                  <span className="text-sm text-text-muted">
                    {topic.author.display_name || t('unknown')} ·{' '}
                    {t('forum.comments', { count: topic.comment_count })} ·{' '}
                    <When iso={topic.last_activity_at} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <MoreButton
            hasNext={query.hasNextPage}
            loading={query.isFetchingNextPage}
            onMore={() => void query.fetchNextPage()}
          />
        </div>
      );
  }
  return (
    <div className="flex flex-col gap-4">
      {writing ? (
        <NewTopic club={club} onDone={() => setWriting(false)} />
      ) : (
        <Button className="self-start" onClick={() => setWriting(true)}>
          {t('forum.new')}
        </Button>
      )}
      {body}
    </div>
  );
}

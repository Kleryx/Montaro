'use client';

import { Button, EmptyState, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { PostCard } from '../PostCard';
import { RulesGate } from '../safety/RulesGate';
import { type Club, clubPostsKey, createClubPost, fetchClubPosts, MAX_POST_TEXT } from './api';
import { ClubError, MoreButton, TEXTAREA_CLASS } from './shared';

/** Posts made for this club: only its members can see them, in this tab and in their feed. */
export function ClubPosts({ club }: { club: Club }) {
  const t = useTranslations('community-clubs');
  const client = useQueryClient();
  const [text, setText] = useState('');
  const fieldId = useId();
  const query = useInfiniteQuery({
    queryKey: clubPostsKey(club.id),
    queryFn: ({ pageParam, signal }) => fetchClubPosts(club.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const post = useMutation({
    mutationFn: () => createClubPost(club.id, text.trim()),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: clubPostsKey(club.id) });
    },
  });

  let list;
  if (query.isPending) {
    list = <Skeleton className="h-40" label={t('loading')} />;
  } else if (query.isError) {
    list = (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={query.error} title={t('posts.loadFailed')} />
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  } else {
    const items = query.data.pages.flatMap((page) => page.items);
    list =
      items.length === 0 ? (
        <EmptyState title={t('posts.empty.title')} description={t('posts.empty.text')} />
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-4">
            {items.map((item) => (
              <li key={item.id}>
                <PostCard post={item} />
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
      <RulesGate>
        {(request) => (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (text.trim() && !post.isPending) request(() => post.mutate());
            }}
          >
            <label htmlFor={fieldId} className="text-sm font-medium">
              {t('posts.write')}
            </label>
            <textarea
              id={fieldId}
              rows={3}
              maxLength={MAX_POST_TEXT}
              value={text}
              disabled={post.isPending}
              onChange={(event) => setText(event.target.value)}
              className={TEXTAREA_CLASS}
            />
            <p className="text-sm text-text-muted">{t('posts.hint')}</p>
            {post.isError ? <ClubError error={post.error} title={t('posts.sendFailed')} /> : null}
            <Button type="submit" className="self-end" disabled={!text.trim() || post.isPending}>
              {post.isPending ? t('posts.sending') : t('posts.send')}
            </Button>
          </form>
        )}
      </RulesGate>
      {list}
    </div>
  );
}

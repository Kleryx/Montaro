'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { communityKey, deletePost, errorKey, fetchPost, postKey } from './client';
import { Comments } from './Comments';
import { CommunityGate } from './CommunityPage';
import { PostCard } from './PostCard';

function Back() {
  const t = useTranslations('community');
  return (
    <Link href="/community" className="inline-flex min-h-11 items-center px-4 text-sm font-medium text-brand underline-offset-2 hover:underline sm:px-0">
      <span aria-hidden="true">← </span>
      {t('post.back')}
    </Link>
  );
}

function Body({ id, userId }: { id: string; userId: string }) {
  const t = useTranslations('community');
  const router = useRouter();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: postKey(id),
    queryFn: ({ signal }) => fetchPost(id, signal),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  const remove = useMutation({
    mutationFn: () => deletePost(id),
    onSuccess: () => {
      client.removeQueries({ queryKey: postKey(id) });
      void client.invalidateQueries({ queryKey: communityKey });
      router.push('/community');
    },
  });

  if (query.isPending) return <Skeleton className="m-4 h-80" label={t('feed.loading')} />;
  if (query.isError) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="flex flex-col items-start gap-3 px-4 sm:px-0">
        <Callout variant="critical" title={gone ? t('post.notFound') : t('post.loadFailed')}>
          {gone ? t('post.notFoundText') : t(`errors.${errorKey(query.error)}`)}
        </Callout>
        {gone ? null : (
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('feed.retry')}
          </Button>
        )}
      </div>
    );
  }

  const post = query.data;
  return (
    <>
      <PostCard post={post} detail />
      {post.author.id === userId ? (
        <div className="flex flex-col items-start gap-2 px-4 sm:px-0">
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(t('post.confirmDelete'))) remove.mutate();
            }}
          >
            {remove.isPending ? t('post.deleting') : t('post.delete')}
          </Button>
          {remove.error ? (
            <p role="alert" className="text-sm font-medium text-critical-text">
              {t('post.deleteFailed')} {t(`errors.${errorKey(remove.error)}`)}
            </p>
          ) : null}
        </div>
      ) : null}
      <Comments post={post} userId={userId} />
    </>
  );
}

/** `/community/posts/[id]`: one post with its comments and replies. */
export function PostPage({ id }: { id: string }) {
  return (
    <CommunityGate next={`/community/posts/${id}`}>
      {(userId) => (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-0 py-4 sm:px-4 sm:py-6">
          <Back />
          <Body id={id} userId={userId} />
        </div>
      )}
    </CommunityGate>
  );
}

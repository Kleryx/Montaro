'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { errorKey, fetchPost, postKey } from './client';
import { Comments } from './Comments';
import { CommunityGate } from './CommunityPage';
import { CommunityShell } from './CommunityShell';
import { PostCard } from './PostCard';
import { PostCardSkeleton } from './PostCardSkeleton';
import { Button, Icon, LoadError, pageClass } from './ui';

function Back() {
  const t = useTranslations('community');
  return (
    <Button asChild variant="ghost" size="sm" icon={<Icon name="back" />} className="self-start pl-2">
      <Link href="/community">{t('post.back')}</Link>
    </Button>
  );
}

function Body({ id, userId }: { id: string; userId: string }) {
  const t = useTranslations('community');
  const query = useQuery({
    queryKey: postKey(id),
    queryFn: ({ signal }) => fetchPost(id, signal),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  if (query.isPending) return <PostCardSkeleton label={t('feed.loading')} />;
  if (query.isError) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return (
      <LoadError
        title={gone ? t('post.notFound') : t('post.loadFailed')}
        text={gone ? t('post.notFoundText') : t(`errors.${errorKey(query.error)}`)}
        retry={t('feed.retry')}
        onRetry={gone ? undefined : () => void query.refetch()}
      />
    );
  }

  const post = query.data;
  return (
    <>
      <PostCard post={post} detail />
      <Comments post={post} userId={userId} />
    </>
  );
}

/** `/community/posts/[id]`: one post with its comments and replies. */
export function PostPage({ id }: { id: string }) {
  return (
    <CommunityShell>
      <CommunityGate next={`/community/posts/${id}`}>
        {(userId) => (
          <div className={`${pageClass} max-w-2xl`}>
            <Back />
            <Body id={id} userId={userId} />
          </div>
        )}
      </CommunityGate>
    </CommunityShell>
  );
}

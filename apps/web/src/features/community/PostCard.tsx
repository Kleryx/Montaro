'use client';

import { Badge } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { getPathname, Link } from '@/i18n/navigation';

import { ActivityShare } from './ActivityShare';
import { errorKey } from './client';
import { PhotoCarousel } from './PhotoCarousel';
import { ReactionBar } from './ReactionBar';
import { totalReactions, usePostReaction, usePostSave } from './reactions';
import type { Post } from './schemas';
import { Avatar, When } from './shared';

function Icon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const actionClass =
  'mt-press inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60';

function ShareButton({ postId }: { postId: string }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 3000);
    return () => clearTimeout(timer);
  }, [state]);

  async function share() {
    const path = getPathname({ href: `/community/posts/${postId}`, locale });
    const url = `${window.location.origin}${path}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ url, title: t('post.shareTitle') });
        return;
      }
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch (error) {
      // The person closing the share sheet is not an error.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setState('failed');
    }
  }

  return (
    <>
      <button type="button" onClick={() => void share()} className={actionClass}>
        <Icon d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
        <span className="sr-only">{t('post.share')}</span>
      </button>
      <span role="status" className={state === 'idle' ? 'sr-only' : 'text-xs text-text-muted'}>
        {state === 'copied' ? t('post.linkCopied') : state === 'failed' ? t('post.shareFailed') : ''}
      </span>
    </>
  );
}

/**
 * A post in the feed or on its own page. Reactions and saves change only after the API answers; if
 * it does not, the error is shown under the card and nothing looks done.
 */
export function PostCard({ post, detail = false }: { post: Post; detail?: boolean }) {
  const t = useTranslations('community');
  const react = usePostReaction(post);
  const save = usePostSave(post);
  const error = react.error ?? save.error;
  const total = totalReactions(post.reaction_counts);
  const photos = post.photos;
  const ref = post.ref;

  const refHref =
    ref?.kind === 'trail' && ref.slug
      ? `/trails/${encodeURIComponent(ref.slug)}`
      : ref && (ref.kind === 'peak' || ref.kind === 'hut')
        ? `/places/${encodeURIComponent(ref.id)}`
        : null;

  return (
    <article
      aria-label={t('post.by', { name: post.author.display_name })}
      className="flex flex-col gap-3 border-y border-border bg-surface py-3 text-text shadow-card sm:rounded-card sm:border"
    >
      <header className="flex items-center gap-3 px-4">
        <Avatar author={post.author} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{post.author.display_name}</span>
          <span className="text-xs text-text-muted">
            <When iso={post.created_at} /> · {t(`visibility.${post.visibility}`)}
          </span>
        </div>
        {post.status === 'hidden' ? <Badge tone="warning">{t('post.hidden')}</Badge> : null}
      </header>

      {photos.length > 0 ? (
        <PhotoCarousel
          photos={photos}
          author={post.author}
          fallbackAlt={t('photo.noDescription')}
          onDoubleTap={() => {
            if (post.my_reaction !== 'heart') react.mutate('heart');
          }}
        />
      ) : null}

      {post.text ? (
        <p className="px-4 break-words whitespace-pre-wrap">{post.text}</p>
      ) : null}

      {ref && (ref.kind === 'trail' || ref.kind === 'peak' || ref.kind === 'hut') ? (
        <div className="px-4">
          <ContextCard
            href={refHref}
            kind={ref.kind}
            name={ref.name}
            thumb={ref.thumb_url ?? null}
          />
        </div>
      ) : null}

      {post.share ? (
        <div className="px-4">
          <ActivityShare share={post.share} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1 px-2">
        <ReactionBar
          counts={post.reaction_counts}
          mine={post.my_reaction}
          pending={react.isPending}
          onChange={(kind) => react.mutate(kind)}
        />
        <div className="ml-auto flex items-center">
          {detail ? (
            <span className={`${actionClass} pointer-events-none`}>
              <Icon d="M4 5h16v11H9l-5 4z" />
              <span>{post.comment_count}</span>
              <span className="sr-only">{t('post.comments', { count: post.comment_count })}</span>
            </span>
          ) : (
            <Link href={`/community/posts/${encodeURIComponent(post.id)}`} className={actionClass}>
              <Icon d="M4 5h16v11H9l-5 4z" />
              <span>{post.comment_count}</span>
              <span className="sr-only">{t('post.openComments', { count: post.comment_count })}</span>
            </Link>
          )}
          <button
            type="button"
            aria-pressed={post.saved}
            disabled={save.isPending}
            onClick={() => save.mutate(!post.saved)}
            className={`${actionClass} ${post.saved ? 'text-brand' : ''}`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5"
              fill={post.saved ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 3h12v18l-6-4-6 4z" />
            </svg>
            <span className="sr-only">{post.saved ? t('post.unsave') : t('post.save')}</span>
          </button>
          <ShareButton postId={post.id} />
        </div>
      </div>
      {total > 0 ? (
        <p className="px-4 text-xs text-text-muted">{t('reactions.total', { count: total })}</p>
      ) : null}
      {error ? (
        <p role="alert" className="px-4 text-sm font-medium text-critical-text">
          {t(`errors.${errorKey(error)}`)}
        </p>
      ) : null}
    </article>
  );
}

/** The trail, peak or hut a post is about: a small card with its picture, when it has one. */
function ContextCard({
  href,
  kind,
  name,
  thumb,
}: {
  href: string | null;
  kind: 'trail' | 'peak' | 'hut';
  name: string | null;
  thumb: string | null;
}) {
  const t = useTranslations('community');
  const body = (
    <>
      {thumb ? (
        <img src={thumb} alt="" className="size-14 shrink-0 rounded-control object-cover" />
      ) : null}
      <span className="flex min-w-0 flex-col">
        <span className="text-xs text-text-muted">{t(`place.${kind}`)}</span>
        <span className="truncate font-semibold">{name ?? t('unknown')}</span>
      </span>
    </>
  );
  const cls = 'flex items-center gap-3 rounded-card border border-border bg-surface-muted p-2';
  return href ? (
    <Link href={href} className={`${cls} hover:border-brand`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

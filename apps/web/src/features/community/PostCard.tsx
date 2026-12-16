'use client';

import { Badge } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { ActivityShare } from './ActivityShare';
import { errorKey } from './client';
import { previewComments, useCommentsPreview } from './commentsPreview';
import { PhotoCarousel } from './PhotoCarousel';
import { PostMenu } from './PostMenu';
import { QuickComment } from './QuickComment';
import { ReactionBar, ReactionIcon } from './ReactionBar';
import { totalReactions, usePostReaction, usePostSave } from './reactions';
import type { Post } from './schemas';
import { SharePost } from './share/SharePost';
import { Avatar, PlaceLine, When } from './shared';

const LONG_PRESS_MS = 500;
const LONG_TEXT = 140;
/** A post with only a short text and no picture shows that text on a calm panel. */
const PANEL_TEXT = 240;

function Icon({ d, filled = false }: { d: string; filled?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6"
      fill={filled ? 'currentColor' : 'none'}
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
  'mt-press inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-medium text-text hover:bg-surface-muted active:bg-tint focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60 motion-reduce:transition-none';

/**
 * A post in the feed or on its own page, laid out like an Instagram card: header, picture across
 * the full width, the row of like / comment / share / save, the likes line, the description and the
 * latest comments with a quick field. Reactions and saves change only after the API answers; if it
 * does not, the error is shown under the card and nothing looks done.
 */
export function PostCard({ post, detail = false }: { post: Post; detail?: boolean }) {
  const t = useTranslations('community');
  const { user } = useSession();
  const react = usePostReaction(post);
  const save = usePostSave(post);
  const preview = useCommentsPreview(post, !detail);
  const error = react.error ?? save.error;
  const total = totalReactions(post.reaction_counts);
  const photos = post.photos;
  const ref = post.ref;
  const userId = user?.id ?? null;
  const mine = userId !== null && userId === post.author.id;

  const [picker, setPicker] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // The short "pop" plays when the API confirms a new like or save, never on a card that was already liked.
  const [likePop, setLikePop] = useState(false);
  const [savePop, setSavePop] = useState(false);
  const wasLiked = useRef(post.my_reaction !== null);
  const wasSaved = useRef(post.saved);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const commentInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const liked = post.my_reaction !== null;
    if (liked && !wasLiked.current) setLikePop(true);
    wasLiked.current = liked;
  }, [post.my_reaction]);

  useEffect(() => {
    if (post.saved && !wasSaved.current) setSavePop(true);
    wasSaved.current = post.saved;
  }, [post.saved]);

  useEffect(
    () => () => {
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    [],
  );

  function cancelPress() {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  }

  function toggleLike() {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (react.isPending) return;
    react.mutate(post.my_reaction ? null : 'heart');
  }

  function focusComment() {
    if (detail) {
      const field = document.querySelector<HTMLTextAreaElement>(
        'section[aria-labelledby="comments-title"] textarea',
      );
      field?.scrollIntoView({ block: 'center' });
      field?.focus();
    } else {
      commentInput.current?.focus();
    }
  }

  const text = post.text;
  const textPanel = photos.length === 0 && !post.share && text.length > 0 && text.length <= PANEL_TEXT;
  const longText = text.length > LONG_TEXT || text.split('\n').length > 3;
  const place =
    ref && (ref.kind === 'trail' || ref.kind === 'peak' || ref.kind === 'hut')
      ? { kind: ref.kind, id: ref.id, name: ref.name }
      : null;

  const previewItems = preview.data
    ? previewComments(preview.data.items, preview.data.next_cursor === null)
    : [];

  return (
    <article
      aria-label={t('post.by', { name: post.author.display_name })}
      className="flex flex-col gap-2 border-y border-border bg-surface py-3 text-text shadow-card transition-shadow duration-200 ease-out hover:shadow-raised sm:rounded-card sm:border"
    >
      <header className="flex items-center gap-3 px-4">
        <Avatar author={post.author} ring />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{post.author.display_name}</span>
          {place ? <PlaceLine place={place} slug={ref?.slug} /> : null}
          <span className="text-xs text-text-muted">
            <When iso={post.created_at} /> · {t(`visibility.${post.visibility}`)}
          </span>
        </div>
        {post.status === 'hidden' ? <Badge tone="warning">{t('post.hidden')}</Badge> : null}
        <PostMenu post={post} mine={mine} detail={detail} />
      </header>

      {photos.length > 0 ? (
        <PhotoCarousel
          photos={photos}
          author={post.author}
          fallbackAlt={t('photo.noDescription')}
          onDoubleTap={() => {
            // Like on a double tap, never take one back; another reaction stays as it is.
            if (post.my_reaction === null && !react.isPending) react.mutate('heart');
          }}
        />
      ) : null}

      {textPanel ? (
        <div className="flex aspect-[4/3] items-center justify-center bg-surface-muted p-8 text-center text-lg break-words whitespace-pre-wrap">
          {text}
        </div>
      ) : null}

      {post.share ? (
        <div className="px-4">
          <ActivityShare share={post.share} />
        </div>
      ) : null}

      <div className="flex items-center gap-0.5 px-2">
        <button
          type="button"
          aria-pressed={post.my_reaction !== null}
          disabled={react.isPending}
          onClick={toggleLike}
          onPointerDown={() => {
            longPressed.current = false;
            cancelPress();
            pressTimer.current = setTimeout(() => {
              longPressed.current = true;
              setPicker(true);
            }, LONG_PRESS_MS);
          }}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onPointerCancel={cancelPress}
          onContextMenu={(event) => {
            event.preventDefault();
            setPicker(true);
          }}
          className={`${actionClass} ${post.my_reaction ? 'text-brand' : ''}`}
        >
          <span
            aria-hidden="true"
            className={`inline-flex ${likePop ? 'community-pop' : ''}`}
            onAnimationEnd={() => setLikePop(false)}
          >
            <ReactionIcon
              kind={post.my_reaction ?? 'heart'}
              filled={post.my_reaction !== null}
              solid
              className="size-6"
            />
          </span>
          <span className="sr-only">{t('post.like')}</span>
        </button>
        <button
          type="button"
          aria-expanded={picker}
          onClick={() => setPicker((open) => !open)}
          className={`${actionClass} -ml-1 min-w-9`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={picker ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
          </svg>
          <span className="sr-only">{t('post.moreReactions')}</span>
        </button>
        <button type="button" onClick={focusComment} className={actionClass}>
          <Icon d="M4 5h16v11H9l-5 4z" />
          {post.comment_count > 0 ? <span>{post.comment_count}</span> : null}
          <span className="sr-only">{t('post.comment')}</span>
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setShareOpen(true)}
          className={actionClass}
        >
          <Icon d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />
          <span className="sr-only">{t('post.share')}</span>
        </button>
        <button
          type="button"
          aria-pressed={post.saved}
          disabled={save.isPending}
          onClick={() => {
            save.mutate(!post.saved);
          }}
          className={`${actionClass} ml-auto ${post.saved ? 'text-brand' : ''}`}
        >
          <span
            aria-hidden="true"
            className={`inline-flex ${savePop ? 'community-pop' : ''}`}
            onAnimationEnd={() => setSavePop(false)}
          >
            <Icon d="M6 3h12v18l-6-4-6 4z" filled={post.saved} />
          </span>
          <span className="sr-only">{post.saved ? t('post.unsave') : t('post.save')}</span>
        </button>
      </div>

      {picker ? (
        <div className="community-elastic px-2">
          <ReactionBar
            counts={post.reaction_counts}
            mine={post.my_reaction}
            pending={react.isPending}
            onChange={(kind) => {
              react.mutate(kind);
              setPicker(false);
            }}
          />
        </div>
      ) : null}

      {total > 0 ? (
        <p className="px-4 text-sm font-semibold">{t('post.likes', { count: total })}</p>
      ) : null}

      {text && !textPanel ? (
        <div className="px-4 text-sm">
          <p
            className={`break-words whitespace-pre-wrap ${expanded ? '' : 'line-clamp-3'}`}
          >
            <span className="font-semibold">{post.author.display_name}</span> {text}
          </p>
          {longText ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
              className="min-h-11 text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              {expanded ? t('post.less') : t('post.more')}
            </button>
          ) : null}
        </div>
      ) : null}

      {detail ? null : (
        <div className="flex flex-col gap-1 px-4 text-sm">
          {post.comment_count > 0 ? (
            <Link
              href={`/community/posts/${encodeURIComponent(post.id)}`}
              className="inline-flex min-h-11 items-center text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              {t('post.viewAllComments', { count: post.comment_count })}
            </Link>
          ) : null}
          {preview.isLoading ? (
            <p role="status" className="text-text-muted">
              {t('comments.loading')}
            </p>
          ) : null}
          {preview.isError ? (
            <p role="alert" className="font-medium text-critical-text">
              {t('comments.loadFailed')} {t(`errors.${errorKey(preview.error)}`)}
            </p>
          ) : null}
          {previewItems.map((comment) => (
            <p key={comment.id} className="line-clamp-2 break-words">
              <span className="font-semibold">{comment.author.display_name}</span> {comment.text}
            </p>
          ))}
        </div>
      )}

      {detail ? null : <QuickComment post={post} inputRef={commentInput} />}

      {error ? (
        <p role="alert" className="px-4 text-sm font-medium text-critical-text">
          {t(`errors.${errorKey(error)}`)}
        </p>
      ) : null}

      {userId ? (
        <SharePost post={post} userId={userId} open={shareOpen} onOpenChange={setShareOpen} />
      ) : null}
    </article>
  );
}

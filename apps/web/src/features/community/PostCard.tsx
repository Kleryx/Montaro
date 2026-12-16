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
import { PostText } from './PostText';
import { QuickComment } from './QuickComment';
import { ReactionBar, ReactionIcon } from './ReactionBar';
import { totalReactions, usePostReaction, usePostSave } from './reactions';
import type { Post, ReactionKind } from './schemas';
import { SharePost } from './share/SharePost';
import { Avatar, PlaceLine, When } from './shared';
import { cardClass, Detail, Icon } from './ui';

const LONG_PRESS_MS = 500;
/** A post with only a short text and no picture shows that text on a calm panel. */
const PANEL_TEXT = 240;

const actionClass =
  'mt-press inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-semibold tabular-nums text-text hover:bg-surface-muted active:bg-tint focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60 motion-reduce:transition-none';

/**
 * A post in the feed or on its own page, laid out like an Instagram card: header, picture across
 * the full width, the row of like / comment / share / save, the likes line, the description and the
 * latest comments with a quick field. Reactions and saves show at once; if the API refuses, the card
 * goes back to how it was and the error is shown under it.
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
  // The short "pop" plays on a new like or save, never on a card that was already liked.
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

  // A new action clears the error of the other one, so an old failure never sits under a success.
  function changeReaction(kind: ReactionKind | null) {
    if (react.isPending) return;
    if (save.isError) save.reset();
    react.mutate(kind);
  }

  function changeSaved() {
    if (save.isPending) return;
    if (react.isError) react.reset();
    save.mutate(!post.saved);
  }

  function toggleLike() {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    changeReaction(post.my_reaction ? null : 'heart');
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
      className={`${cardClass} flex flex-col gap-2.5 py-4`}
    >
      <header className="flex items-center gap-3 pr-2 pl-4 sm:pr-3 sm:pl-5">
        <Avatar author={post.author} size={44} ring />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{post.author.display_name}</span>
          {place ? <PlaceLine place={place} slug={ref?.slug} /> : null}
          <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-text-muted">
            <span className="inline-flex items-center gap-1">
              <Icon name="clock" className="size-3.5" />
              <When iso={post.created_at} />
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Icon
                name={post.visibility === 'public' ? 'globe' : post.visibility === 'group' ? 'people' : 'lock'}
                className="size-3.5"
              />
              {t(`visibility.${post.visibility}`)}
            </span>
          </span>
        </div>
        {post.status === 'hidden' ? (
          <Badge tone="warning" className="gap-1">
            <Icon name="warning" className="size-3.5" />
            {t('post.hidden')}
          </Badge>
        ) : null}
        <PostMenu post={post} mine={mine} detail={detail} />
      </header>

      {photos.length > 0 ? (
        <PhotoCarousel
          photos={photos}
          author={post.author}
          fallbackAlt={t('photo.noDescription')}
          onDoubleTap={() => {
            // Like on a double tap, never take one back; another reaction stays as it is.
            if (post.my_reaction === null) changeReaction('heart');
          }}
        />
      ) : null}

      {textPanel ? (
        <p className="community-quote mx-3 flex min-h-48 items-center justify-center rounded-2xl px-6 py-10 text-center text-xl leading-snug font-semibold break-words whitespace-pre-wrap sm:mx-4 sm:min-h-56 sm:px-10">
          {text}
        </p>
      ) : null}

      {post.share ? (
        <div className="px-3 sm:px-4">
          <ActivityShare share={post.share} />
        </div>
      ) : null}

      <div className="flex items-center gap-0.5 px-2 sm:px-3">
        <button
          type="button"
          aria-pressed={post.my_reaction !== null}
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
          className={`${actionClass} ${post.my_reaction ? 'community-liked' : ''}`}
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
          className={`${actionClass} -ml-2.5 min-w-8 px-1 text-text-muted`}
        >
          <Icon name={picker ? 'up' : 'down'} className="size-4" />
          <span className="sr-only">{t('post.moreReactions')}</span>
        </button>
        <button type="button" onClick={focusComment} className={actionClass}>
          <Icon name="chat" className="size-6" />
          {post.comment_count > 0 ? <span>{post.comment_count}</span> : null}
          <span className="sr-only">{t('post.comment')}</span>
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setShareOpen(true)}
          className={actionClass}
        >
          <Icon name="send" className="size-[22px]" />
          <span className="sr-only">{t('post.share')}</span>
        </button>
        <button
          type="button"
          aria-pressed={post.saved}
          onClick={changeSaved}
          className={`${actionClass} ml-auto ${post.saved ? 'text-brand' : ''}`}
        >
          <span
            aria-hidden="true"
            className={`inline-flex ${savePop ? 'community-pop' : ''}`}
            onAnimationEnd={() => setSavePop(false)}
          >
            <Icon name="bookmark" filled={post.saved} className="size-6" />
          </span>
          <span className="sr-only">{post.saved ? t('post.unsave') : t('post.save')}</span>
        </button>
      </div>

      {picker ? (
        <div className="community-elastic community-inset mx-3 p-1 sm:mx-4">
          <ReactionBar
            counts={post.reaction_counts}
            mine={post.my_reaction}
            pending={react.isPending}
            onChange={(kind) => {
              changeReaction(kind);
              setPicker(false);
            }}
          />
        </div>
      ) : null}

      {total > 0 ? (
        <p className="flex items-center gap-1.5 px-4 text-sm font-semibold sm:px-5">
          <Icon name="heart" filled className="community-liked size-4" />
          {t('post.likes', { count: total })}
        </p>
      ) : null}

      {text && !textPanel ? (
        <PostText name={post.author.display_name} text={text} full={detail} />
      ) : null}

      {detail ? null : (
        <div className="flex flex-col gap-1 px-4 text-sm empty:hidden sm:px-5">
          {post.comment_count > 0 ? (
            <Link
              href={`/community/posts/${encodeURIComponent(post.id)}`}
              className="inline-flex min-h-9 w-fit items-center font-medium text-text-muted hover:text-text pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-focus"
            >
              <Detail icon="chat">{t('post.viewAllComments', { count: post.comment_count })}</Detail>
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
        <p role="alert" className="px-4 text-sm font-medium text-critical-text sm:px-5">
          {t(`errors.${errorKey(error)}`)}
        </p>
      ) : null}

      {userId ? (
        <SharePost post={post} userId={userId} open={shareOpen} onOpenChange={setShareOpen} />
      ) : null}
    </article>
  );
}

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, type Ref, useId, useState } from 'react';

import { commentsKey, createComment, errorKey, patchPost } from './client';
import { commentsPreviewKey } from './commentsPreview';
import { type Post, MAX_COMMENT_TEXT } from './schemas';

/** The quick comment field of the card. The count and the list change only after the API accepts it. */
export function QuickComment({ post, inputRef }: { post: Post; inputRef: Ref<HTMLInputElement> }) {
  const t = useTranslations('community');
  const client = useQueryClient();
  const id = useId();
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () => createComment(post.id, text.trim(), null),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: commentsKey(post.id) });
      void client.invalidateQueries({ queryKey: commentsPreviewKey(post.id) });
      patchPost(client, post.id, (old) => ({ ...old, comment_count: old.comment_count + 1 }));
    },
  });
  const failure = send.error;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (text.trim() && !send.isPending) send.mutate();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1 px-4">
      <div className="flex items-center gap-2 border-t border-border pt-2">
        <label htmlFor={id} className="sr-only">
          {t('post.quickComment')}
        </label>
        <input
          id={id}
          ref={inputRef}
          type="text"
          value={text}
          maxLength={MAX_COMMENT_TEXT}
          disabled={send.isPending}
          placeholder={t('post.quickComment')}
          onChange={(event) => setText(event.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-focus"
        />
        {text.trim() ? (
          <button
            type="submit"
            disabled={send.isPending}
            className="community-elastic mt-press min-h-11 rounded-full px-3 text-sm font-semibold text-brand hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60 motion-reduce:transition-none"
          >
            {send.isPending ? t('comments.sending') : t('post.quickSend')}
          </button>
        ) : null}
      </div>
      {failure ? (
        <p role="alert" className="text-sm font-medium text-critical-text">
          {t('comments.sendFailed')} {t(`errors.${errorKey(failure)}`)}
        </p>
      ) : null}
    </form>
  );
}

'use client';

import { IconButton } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/i18n/routing';

import { collectionUrl } from './collectionLink';

const COPIED_MS = 2500;

function LinkIcon({ done }: { done: boolean }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {done ? (
        <path d="M20 6 9 17l-5-5" />
      ) : (
        <>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </>
      )}
    </svg>
  );
}

/** Icon button on a collection card that copies the collection link; shows "Copied" or the error. */
export function CopyLinkButton({ collectionId }: { collectionId: string }) {
  const t = useTranslations('collections');
  const locale = useLocale() as Locale;
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(collectionUrl(collectionId, locale));
      setState('copied');
      window.setTimeout(() => setState('idle'), COPIED_MS);
    } catch {
      setState('failed');
    }
  }

  return (
    <div className="flex items-center gap-2">
      <IconButton
        label={state === 'copied' ? t('list.copied') : t('list.copyLink')}
        icon={<LinkIcon done={state === 'copied'} />}
        onClick={() => void copy()}
      />
      <span role="status" className="text-sm text-text-muted">
        {state === 'copied' ? t('list.copied') : null}
      </span>
      {state === 'failed' ? (
        <span role="alert" className="text-sm font-medium text-critical-text">
          {t('errors.copyFailed')}
        </span>
      ) : null}
    </div>
  );
}

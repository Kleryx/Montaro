'use client';

import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';

import { getPathname } from '@/i18n/navigation';

/** The full address of a post on this site, in the active language. Browser only. */
export function postUrl(postId: string, locale: string): string {
  const path = getPathname({ href: `/community/posts/${postId}`, locale });
  return `${window.location.origin}${path}`;
}

/** Copies the link of a post; `state` says what happened, for a status line. */
export function useCopyPostLink(postId: string) {
  const locale = useLocale();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 3000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(postUrl(postId, locale));
      setState('copied');
    } catch {
      setState('failed');
    }
  }
  return { state, copy };
}

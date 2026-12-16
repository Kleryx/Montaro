'use client';

import { Button, Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { clubErrorKey, type ClubRole } from './api';

export const TEXTAREA_CLASS =
  'w-full rounded-control border-[1.5px] border-border-strong bg-surface p-3 text-base text-text focus-visible:outline-2 focus-visible:outline-focus';

/** The reason of a failed request, in words; never a made-up success. */
export function ClubError({ error, title }: { error: unknown; title: string }) {
  const t = useTranslations('community-clubs');
  return (
    <Callout variant="critical" title={title}>
      {t(`errors.${clubErrorKey(error)}`)}
    </Callout>
  );
}

export function isStaff(role: ClubRole | null): boolean {
  return role === 'admin' || role === 'moderator';
}

/** Loads the next page when the end of the list comes into view, with a button as the fallback. */
export function MoreButton({
  hasNext,
  loading,
  onMore,
}: {
  hasNext: boolean;
  loading: boolean;
  onMore: () => void;
}) {
  const t = useTranslations('community-clubs');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = end.current;
    if (!node || !hasNext || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !loading) onMore();
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNext, loading, onMore]);
  if (!hasNext) return null;
  return (
    <div ref={end} className="flex justify-center">
      <Button variant="secondary" disabled={loading} onClick={onMore}>
        {loading ? t('loading') : t('more')}
      </Button>
    </div>
  );
}

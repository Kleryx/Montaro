'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { useSavedIds, useToggleSaved } from './hooks';

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M6 3h12v18l-6-4-6 4z" />
    </svg>
  );
}

/** "Save" on the trail page: optimistic, reverted with a message when the API refuses. */
export function SaveTrailButton({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('saved');
  const router = useRouter();
  const pathname = usePathname();
  const { query, anonymous } = useSavedIds();
  const toggle = useToggleSaved();

  const saved = query.data?.ids.includes(trail.id) ?? false;
  const unavailable = query.isError && !anonymous;

  function onClick() {
    if (anonymous) {
      const here = `${pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    toggle.mutate({ trailId: trail.id, saved: !saved });
  }

  let message: string | null = null;
  if (toggle.error instanceof ApiError && toggle.error.code === 'saved_limit_reached') {
    message = t('button.limitReached');
  } else if (toggle.error instanceof ApiError && toggle.error.code === 'trail_not_found') {
    message = t('button.notFound');
  } else if (toggle.isError) {
    message = t('button.error');
  } else if (unavailable) {
    message = t('button.unavailable');
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        aria-pressed={saved}
        disabled={query.isPending || unavailable}
        onClick={onClick}
      >
        <BookmarkIcon filled={saved} />
        {saved ? t('button.saved') : t('button.save')}
      </Button>
      {message ? (
        <p role="alert" className="w-full text-sm font-medium text-critical md:w-auto">
          {message}
        </p>
      ) : null}
    </>
  );
}

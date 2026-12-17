'use client';

import { Tooltip, buttonVariants } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import type { TrailDetail } from '@/features/trail-page/api';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { useSavedIds, useToggleSaved } from './hooks';

function HeartIcon({ filled }: { filled: boolean }) {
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
      <path d="M12 20.5s-7.5-4.6-9.3-9.1C1.5 8.3 3.4 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.6 0 5.5 3.8 4.3 6.9-1.8 4.5-9.3 9.1-9.3 9.1z" />
    </svg>
  );
}

/** The heart on the trail page: adds to favourites, optimistic, reverted with a message when the API refuses. */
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
      <Tooltip content={saved ? t('button.saved') : t('button.save')}>
        <button
          type="button"
          aria-label={t('button.save')}
          aria-pressed={saved}
          disabled={query.isPending || unavailable}
          onClick={onClick}
          className={`${buttonVariants({ variant: 'secondary' })} w-11 !px-0 ${saved ? 'text-[#E5484D]' : ''}`}
        >
          <HeartIcon filled={saved} />
        </button>
      </Tooltip>
      {message ? (
        <p role="alert" className="w-full text-sm font-medium text-critical md:w-auto">
          {message}
        </p>
      ) : null}
    </>
  );
}

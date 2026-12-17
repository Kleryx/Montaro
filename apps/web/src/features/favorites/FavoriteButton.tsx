'use client';

import { Tooltip, TooltipProvider } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import type { FavoriteKind } from './api';
import { useFavoriteIds, useToggleFavorite } from './hooks';

function HeartIcon({ filled, size }: { filled: boolean; size: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M12 20.5s-7.5-4.6-9.3-9.1C1.5 8.3 3.4 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.6 0 5.5 3.8 4.3 6.9-1.8 4.5-9.3 9.1-9.3 9.1z" />
    </svg>
  );
}

/**
 * The heart, the same for every kind of item. Borderless; when it is on, a black heart on the
 * brand lime. Adding pops it with a short ring (none with reduced motion).
 */
export function FavoriteButton({
  kind,
  id,
  size = 'md',
  className = '',
}: {
  kind: FavoriteKind;
  id: string;
  /** `sm` for cards in a list. */
  size?: 'md' | 'sm';
  className?: string;
}) {
  const t = useTranslations('saved');
  const router = useRouter();
  const pathname = usePathname();
  const { query, anonymous } = useFavoriteIds();
  const toggle = useToggleFavorite();
  const [pop, setPop] = useState(0);

  const on = (kind === 'trail' ? query.data?.trails : query.data?.places)?.includes(id) ?? false;
  const unavailable = query.isError && !anonymous;
  const label = on ? t('button.remove') : t('button.save');

  function onClick() {
    if (anonymous) {
      router.push(`/login?next=${encodeURIComponent(`${pathname}${window.location.search}`)}`);
      return;
    }
    if (!on) setPop((n) => n + 1);
    toggle.mutate({ kind, id, on: !on });
  }

  let message: string | null = null;
  if (toggle.error instanceof ApiError && toggle.error.code.endsWith('limit_reached')) {
    message = t('button.limitReached');
  } else if (toggle.isError) {
    message = t('button.error');
  } else if (unavailable) {
    message = t('button.unavailable');
  }

  return (
    <TooltipProvider>
      <Tooltip content={size === 'sm' && message ? message : label}>
        <button
          key={pop}
          type="button"
          aria-label={t('button.save')}
          aria-pressed={on}
          disabled={query.isPending || unavailable}
          onClick={onClick}
          className={`mt-fav inline-flex ${size === 'sm' ? 'size-9' : 'size-11'} shrink-0 items-center justify-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 motion-reduce:transition-none ${
            on ? 'bg-chrome-accent text-[#000]' : 'text-text hover:bg-surface-muted'
          } ${pop > 0 && on ? 'mt-fav-pop' : ''} ${className}`}
        >
          <HeartIcon filled={on} size={size === 'sm' ? 18 : 20} />
        </button>
      </Tooltip>
      {message && size === 'md' ? (
        <p role="alert" className="w-full text-sm font-medium text-critical">
          {message}
        </p>
      ) : null}
    </TooltipProvider>
  );
}

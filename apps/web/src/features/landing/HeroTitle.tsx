'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { fetchMe, meQueryKey } from '@/features/auth/client';
import { ApiError } from '@/lib/api';

async function fetchMeOrNull(signal?: AbortSignal) {
  try {
    return await fetchMe(signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/**
 * The main title of the hero (#680). A signed-in visitor is greeted by the display name of the
 * account; anonymous visitors, and any failure to read the account, keep the usual title.
 */
export function HeroTitle() {
  const t = useTranslations('landing');
  const { data } = useQuery({ queryKey: meQueryKey, queryFn: ({ signal }) => fetchMeOrNull(signal) });
  const name = data?.display_name?.trim();
  return (
    <h1
      id="landing-title"
      className="text-5xl leading-[1.02] font-semibold tracking-[-0.035em] text-balance md:text-7xl lg:text-8xl"
    >
      {name ? t('hero.greeting', { name }) : t('hero.title')}
    </h1>
  );
}

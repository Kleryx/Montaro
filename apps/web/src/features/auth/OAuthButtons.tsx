'use client';

import { buttonVariants } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { API_URL } from '@/lib/api';
import { Link } from '@/i18n/navigation';

import { TERMS_VERSION } from './constants';
import { safeNext } from './next';

export function oauthStartUrl(provider: 'google' | 'apple', next: string): string {
  const query = new URLSearchParams({ next: safeNext(next), terms_version: TERMS_VERSION });
  return `${API_URL}/api/v1/auth/oauth/${provider}/start?${query.toString()}`;
}

/** "Continue with Google / Apple" links (full-page redirects to the API) and the terms notice. */
export function OAuthButtons({ next }: { next: string }) {
  const t = useTranslations('auth');
  const className = buttonVariants({ variant: 'secondary' });
  return (
    <div className="flex flex-col gap-3">
      <a className={className} href={oauthStartUrl('google', next)}>
        {t('oauth.google')}
      </a>
      <a className={className} href={oauthStartUrl('apple', next)}>
        {t('oauth.apple')}
      </a>
      <p className="text-sm text-text-muted">
        {t.rich('oauth.terms', {
          terms: (chunks) => (
            <Link href="/legal/terms" className="underline">
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link href="/legal/privacy" className="underline">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}

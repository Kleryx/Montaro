'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

export function LoginRequired() {
  const t = useTranslations('gear');
  return (
    <p>
      {t('login.required')}{' '}
      <Link href="/login?next=/gear" className="underline">
        {t('login.link')}
      </Link>
    </p>
  );
}

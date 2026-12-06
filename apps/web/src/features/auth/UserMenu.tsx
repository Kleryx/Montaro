'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

/** Slot: replaced by the account menu in the authentication issue. */
export function UserMenu() {
  const t = useTranslations('common');
  return (
    <Link href="/login" className="flex min-h-11 items-center rounded px-3 hover:bg-white/10">
      {t('nav.login')}
    </Link>
  );
}

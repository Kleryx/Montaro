'use client';

import { useTranslations } from 'next-intl';

import { useOnlineStatus } from '@/lib/online';

export function OfflineBanner() {
  const t = useTranslations('common');
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div
      role="status"
      className="bg-[#E8A23D] px-4 py-2 text-center text-sm font-medium text-[#14201B]"
    >
      {t('states.offline')}
    </div>
  );
}

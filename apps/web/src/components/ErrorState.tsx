'use client';

import { useTranslations } from 'next-intl';

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const t = useTranslations('common');
  return (
    <section role="alert" className="space-y-3">
      <p className="font-medium">{message ?? t('states.error')}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 rounded bg-[#173F35] px-4 text-white hover:bg-[#39765B]"
        >
          {t('actions.retry')}
        </button>
      ) : null}
    </section>
  );
}

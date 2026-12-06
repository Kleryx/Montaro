'use client';

import { Button, Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const t = useTranslations('common');
  return (
    <div className="space-y-3">
      <Callout variant="critical" title={message ?? t('states.error')} />
      {onRetry ? <Button onClick={onRetry}>{t('actions.retry')}</Button> : null}
    </div>
  );
}

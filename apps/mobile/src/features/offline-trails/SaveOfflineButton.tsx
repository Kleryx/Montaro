import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/features/trail/ui';

/**
 * Slot of the trail page for saving the trail offline. Another issue builds the real button; until
 * then it is shown disabled, with the reason, and never pretends to save anything.
 */
export function SaveOfflineButton(_props: { slug: string; trailId: string }): ReactNode {
  const t = useTranslations('mobile-trail');
  return (
    <ActionButton
      label={t('actions.saveOffline')}
      hint={t('actions.saveOfflineSoon')}
      disabled
      onPress={() => undefined}
    />
  );
}

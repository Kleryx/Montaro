import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/features/trail/ui';

/**
 * Slot of the trail page for contributions. Another issue builds the real button; until then it is
 * shown disabled, with the reason.
 */
export function ContributeButton(_props: { slug: string; trailId: string }): ReactNode {
  const t = useTranslations('mobile-trail');
  return (
    <ActionButton
      label={t('actions.contribute')}
      hint={t('actions.contributeSoon')}
      disabled
      onPress={() => undefined}
    />
  );
}

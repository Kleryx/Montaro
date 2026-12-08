import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

/** The fixed text of #188: what Montaro checked about a guide, and what it did not. */
export function GuidesDisclaimer() {
  const t = useTranslations('guides');
  return <Callout variant="info" title={t('disclaimer')} />;
}

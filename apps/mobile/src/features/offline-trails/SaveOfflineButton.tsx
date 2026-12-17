import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { downloadIcon } from '@/features/hub/icons';
import { ActionButton, Notice } from '@/features/trail/ui';
import { useIsOffline } from '@/lib/network';

import { useOfflineActions, useOfflineItems } from './useOfflineItems';

/**
 * Slot of the trail page: makes the trail available offline (details, profile, places, emergency
 * landmarks and the map along the trail), shows the real state, and removes the data again.
 */
export function SaveOfflineButton({ slug, trailId }: { slug: string; trailId: string }): ReactNode {
  const t = useTranslations('mobile-saved');
  const items = useOfflineItems();
  const actions = useOfflineActions();
  const offline = useIsOffline();
  const [error, setError] = useState<string | null>(null);
  const item = items.find((entry) => entry.kind === 'trail' && entry.id === trailId);
  const status = item?.status ?? 'none';
  const busy = status === 'queued' || status === 'downloading';

  const press = async (): Promise<void> => {
    setError(null);
    if (status === 'ready') {
      await actions.remove('trail', trailId);
      return;
    }
    const code = await actions.download('trail', trailId, slug);
    if (code) setError(code);
  };

  const label =
    status === 'ready'
      ? t('offlineButton.ready')
      : busy
        ? t(`status.${status}`)
        : status === 'error'
          ? t('offlineButton.retry')
          : t('offlineButton.save');

  return (
    <View>
      <ActionButton
        label={label}
        hint={status === 'ready' ? t('offlineButton.removeHint') : undefined}
        pressed={status === 'ready'}
        icon={downloadIcon}
        disabled={busy || (offline && status !== 'ready')}
        onPress={() => void press()}
      />
      {offline && status !== 'ready' && !busy ? (
        <Notice glyph="ℹ">{t('offlineButton.needsInternet')}</Notice>
      ) : null}
      {error ? (
        <View accessibilityLiveRegion="polite">
          <Notice alert>{t(`errors.${error}`)}</Notice>
        </View>
      ) : null}
    </View>
  );
}

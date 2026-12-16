import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { Button, useMe } from '@/features/auth';
import { usePreferences } from '@/providers/preferences';

import {
  declineOffer,
  requestPermission,
  shouldOfferPermission,
  type PermissionContext,
} from './permission';
import { registerPushDevice } from './registration';

export type OfferResult = 'skipped' | 'declined' | 'granted' | 'denied';

/**
 * Our own question before the phone's permission dialog, shown in context: after the first saved
 * trail or when a trip plan is confirmed. Renders nothing when there is nothing to ask.
 */
export function PermissionOffer({
  context,
  onDone,
}: {
  context: PermissionContext;
  onDone?(result: OfferResult): void;
}): ReactNode {
  const t = useTranslations('mobile-notifications');
  const { palette, locale } = usePreferences();
  const me = useMe();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    shouldOfferPermission(context)
      .then((offer) => {
        if (!active) return;
        setVisible(offer);
        if (!offer) onDone?.('skipped');
      })
      .catch(() => active && onDone?.('skipped'));
    return () => {
      active = false;
    };
    // `onDone` is a callback of the caller; checking again on every render is not wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context]);

  async function accept(): Promise<void> {
    setBusy(true);
    let granted = false;
    try {
      granted = await requestPermission(context);
      if (granted && me.data) await registerPushDevice(locale);
    } finally {
      setBusy(false);
      setVisible(false);
      onDone?.(granted ? 'granted' : 'denied');
    }
  }

  async function decline(): Promise<void> {
    await declineOffer(context);
    setVisible(false);
    onDone?.('declined');
  }

  if (!visible) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text accessibilityRole="header" style={[styles.question, { color: palette.text }]}>
        {t(`offer.${context}.question`)}
      </Text>
      <Text style={{ color: palette['text-muted'] }}>{t(`offer.${context}.hint`)}</Text>
      <Button label={t('offer.accept')} disabled={busy} onPress={() => void accept()} />
      <Button
        variant="secondary"
        label={t('offer.decline')}
        disabled={busy}
        onPress={() => void decline()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 16, borderRadius: 12, borderWidth: 1 },
  question: { fontSize: 17, fontWeight: '600' },
});

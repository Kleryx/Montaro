import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { Button, Choice } from '../recording/ui';
import { LiveShareBanner } from './LiveShareBanner';
import { DURATION_HOURS, MAX_LABEL_LENGTH, type LiveShareErrorCode } from './manager';
import { useLiveShare, useMinuteClock } from './runtime';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function planIdFrom(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && UUID.test(first) ? first : null;
}

/** Start from the profile or from navigation: consent every time, then a link to send with the system share sheet. */
export function LiveShareScreen(): ReactNode {
  const t = useTranslations('mobile-live-share');
  const format = useFormatter();
  const { palette } = usePreferences();
  const { manager, snapshot } = useLiveShare();
  const params = useLocalSearchParams<{ planId?: string }>();
  const planId = planIdFrom(params.planId);

  const [hours, setHours] = useState<number>(DURATION_HOURS[0]);
  const [label, setLabel] = useState('');
  const [withPlan, setWithPlan] = useState(false);

  const notification = useMemo(
    () => ({ title: t('notification.title'), body: t('notification.body') }),
    [t],
  );

  useEffect(() => {
    void manager.restore(notification);
  }, [manager, notification]);

  const clock = useMinuteClock(snapshot.status === 'idle');
  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };

  function onStart(): void {
    // The dialog is shown at every start; nothing is sent or recorded before "Share".
    const until = format.dateTime(Date.now() + hours * 3_600_000, { timeStyle: 'short' });
    Alert.alert(t('consent.title'), t('consent.message', { time: until }), [
      { text: t('consent.cancel'), style: 'cancel' },
      {
        text: t('consent.accept'),
        onPress: () =>
          void manager.start({
            durationMinutes: hours * 60,
            label,
            planId: withPlan ? planId : null,
            consented: true,
            notification,
          }),
      },
    ]);
  }

  async function onSend(): Promise<void> {
    if (!snapshot.share) return;
    try {
      await Share.share({ message: t('share.message', { url: snapshot.share.shareUrl }) });
    } catch {
      // The user closed the share sheet or the system could not open it; the link stays on screen.
    }
  }

  const errorText = (code: LiveShareErrorCode): string => t(`errors.${code}`);
  const errorBlock = snapshot.error ? (
    <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
      {errorText(snapshot.error)}
    </Text>
  ) : null;

  if (snapshot.status === 'active' && snapshot.share) {
    const until = format.dateTime(snapshot.share.expiresAt, { timeStyle: 'short' });
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg }}>
        <LiveShareBanner />
        <ScrollView contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={[styles.title, textColor]}>
            {t('active.title')}
          </Text>
          <Text style={[styles.body, mutedColor]}>{t('active.until', { time: until })}</Text>
          {snapshot.share.label ? (
            <Text style={[styles.body, textColor]}>{snapshot.share.label}</Text>
          ) : null}
          <Text selectable style={[styles.body, textColor]}>
            {snapshot.share.shareUrl}
          </Text>
          {errorBlock}
          <Button label={t('active.send')} onPress={() => void onSend()} />
          <Button label={t('active.stop')} kind="danger" onPress={() => void manager.stop()} />
        </ScrollView>
      </View>
    );
  }

  if (snapshot.status === 'ended') {
    return (
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, textColor]}>
          {t('ended.title')}
        </Text>
        <Text accessibilityRole="alert" style={[styles.body, textColor]}>
          {t(`ended.${snapshot.endReason ?? 'stopped'}`)}
        </Text>
        {errorBlock}
        <Button label={t('ended.again')} onPress={() => manager.reset()} />
      </ScrollView>
    );
  }

  const starting = snapshot.status === 'starting';
  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text accessibilityRole="header" style={[styles.title, textColor]}>
        {t('title')}
      </Text>
      <Text style={[styles.body, mutedColor]}>{t('intro')}</Text>
      <Text style={[styles.label, textColor]}>{t('form.duration')}</Text>
      <View accessibilityRole="radiogroup" style={styles.row}>
        {DURATION_HOURS.map((value) => (
          <Choice
            key={value}
            label={t('form.hours', { count: value })}
            selected={hours === value}
            onPress={() => setHours(value)}
          />
        ))}
      </View>
      <Text style={[styles.hint, mutedColor]}>
        {t('form.endsAt', { time: format.dateTime(clock + hours * 3_600_000, { timeStyle: 'short' }) })}
      </Text>
      <Text style={[styles.label, textColor]}>{t('form.label')}</Text>
      <TextInput
        value={label}
        onChangeText={setLabel}
        maxLength={MAX_LABEL_LENGTH}
        accessibilityLabel={t('form.label')}
        placeholder={t('form.labelPlaceholder')}
        placeholderTextColor={palette['text-muted']}
        style={[
          styles.input,
          { color: palette.text, backgroundColor: palette.surface, borderColor: palette['border-strong'] },
        ]}
      />
      {planId ? (
        <View style={styles.switchRow}>
          <Text style={[styles.body, textColor, { flex: 1 }]}>{t('form.plan')}</Text>
          <Switch
            value={withPlan}
            onValueChange={setWithPlan}
            accessibilityLabel={t('form.plan')}
            accessibilityHint={t('form.planHint')}
          />
        </View>
      ) : null}
      {errorBlock}
      <Button label={t('form.start')} disabled={starting} onPress={onStart} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  body: { fontSize: 16 },
  label: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
});

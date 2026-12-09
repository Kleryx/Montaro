import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { Settings } from '@/components/Settings';
import { Button, logout, Notice, useMe, useSetMe, webUrl } from '@/features/auth';
import { AppleHealthSection } from '@/features/health-apple';
import { HealthConnectSection } from '@/features/health-android';
import { SignalConsentScreen } from '@/features/signal';
import { TripPlansSection } from '@/features/trip-plan';
import { usePreferences } from '@/providers/preferences';

import { useLocalAccountStore } from './localStore';

function Section({ title, children }: { title: string; children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function BatterySaver(): ReactNode {
  const t = useTranslations('mobile-auth');
  const { palette } = usePreferences();
  const store = useLocalAccountStore();
  const [value, setValue] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    store
      .getBatterySaver()
      .then((saved) => active && setValue(saved))
      .catch(() => active && setValue(false));
    return () => {
      active = false;
    };
  }, [store]);

  async function change(next: boolean): Promise<void> {
    const previous = value;
    setValue(next);
    setFailed(false);
    try {
      await store.setBatterySaver(next);
    } catch {
      setValue(previous);
      setFailed(true);
    }
  }

  return (
    <View style={styles.group}>
      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={{ color: palette.text, fontSize: 16 }}>{t('profile.batterySaver')}</Text>
          <Text style={{ color: palette['text-muted'] }}>{t('profile.batterySaverHint')}</Text>
        </View>
        <Switch
          accessibilityLabel={t('profile.batterySaver')}
          accessibilityHint={t('profile.batterySaverHint')}
          value={value === true}
          disabled={value === null}
          onValueChange={(next) => void change(next)}
          trackColor={{ true: palette.brand, false: palette['border-strong'] }}
          style={styles.switch}
        />
      </View>
      {failed ? <Notice tone="error">{t('profile.batterySaverFailed')}</Notice> : null}
    </View>
  );
}

/** Name and email, app settings, links to the account pages on the web, and signing out. */
export function ProfileScreen(): ReactNode {
  const t = useTranslations('mobile-auth');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const me = useMe();
  const setMe = useSetMe();
  const queryClient = useQueryClient();
  const store = useLocalAccountStore();

  const [unsent, setUnsent] = useState<number | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signalOpen, setSignalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openWeb(path: string): Promise<void> {
    setError(null);
    try {
      await Linking.openURL(webUrl(path, locale));
    } catch {
      setError(t('errors.open_link_failed'));
    }
  }

  async function signOut(): Promise<void> {
    setUnsent(null);
    setSigningOut(true);
    setError(null);
    try {
      await logout();
    } catch {
      setSigningOut(false);
      setError(t('profile.signOutFailed'));
      return;
    }
    try {
      await store.clearAccountData();
    } catch {
      setError(t('errors.generic'));
    }
    queryClient.clear();
    setMe(null);
    setSigningOut(false);
  }

  async function requestSignOut(): Promise<void> {
    setError(null);
    let count = 0;
    try {
      count = await store.pendingCount();
    } catch {
      setError(t('errors.generic'));
      return;
    }
    if (count > 0) setUnsent(count);
    else await signOut();
  }

  let account: ReactNode;
  if (me.isPending) {
    account = <Text style={{ color: palette['text-muted'] }}>{t('profile.loading')}</Text>;
  } else if (me.isError && !me.data) {
    account = (
      <View style={styles.group}>
        <Notice tone="error">{t('profile.loadFailed')}</Notice>
        <Button variant="secondary" label={t('profile.retry')} onPress={() => void me.refetch()} />
      </View>
    );
  } else if (me.data === null) {
    account = (
      <View style={styles.group}>
        <Text style={{ color: palette.text }}>{t('profile.signedOut')}</Text>
        <Button label={t('profile.signIn')} onPress={() => router.push('/login')} />
      </View>
    );
  } else {
    account = (
      <View style={styles.group}>
        <Text style={{ color: palette['text-muted'] }}>{t('profile.name')}</Text>
        <Text style={[styles.value, { color: palette.text }]}>{me.data.display_name}</Text>
        <Text style={{ color: palette['text-muted'] }}>{t('profile.email')}</Text>
        <Text style={[styles.value, { color: palette.text }]}>{me.data.email}</Text>
      </View>
    );
  }

  const signedIn = Boolean(me.data);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('profile.title')}
      </Text>
      {account}

      <Section title={t('profile.settings')}>
        <Settings />
        <BatterySaver />
      </Section>

      <AppleHealthSection />

      <HealthConnectSection />

      <TripPlansSection />

      <Section title={t('profile.safety')}>
        <Button
          variant="secondary"
          label={t('profile.signalEntry')}
          onPress={() => setSignalOpen(true)}
        />
        <Button
          variant="secondary"
          label={t('profile.groups')}
          onPress={() => router.push('/group')}
        />
        <Button
          variant="secondary"
          label={t('profile.emergencyEntry')}
          onPress={() => router.push('/emergency')}
        />
      </Section>

      <Modal visible={signalOpen} animationType="slide" onRequestClose={() => setSignalOpen(false)}>
        <View style={[styles.sheet, { backgroundColor: palette.bg }]}>
          <View style={styles.flex}>
            <SignalConsentScreen />
          </View>
          <View style={styles.sheetClose}>
            <Button
              variant="secondary"
              label={t('profile.closeSheet')}
              onPress={() => setSignalOpen(false)}
            />
          </View>
        </View>
      </Modal>

      {error ? <Notice tone="error">{error}</Notice> : null}

      {signedIn ? (
        <Section title={t('profile.account')}>
          <Button
            variant="secondary"
            label={t('profile.myData')}
            onPress={() => void openWeb('/account/data')}
          />
          <Button
            variant="danger"
            label={t('profile.deleteAccount')}
            onPress={() => void openWeb('/account/data')}
          />
          {unsent !== null ? (
            <View style={styles.group}>
              <Notice tone="error">{t('profile.unsentWarning', { n: unsent })}</Notice>
              <Button
                variant="danger"
                label={t('profile.unsentConfirm')}
                onPress={() => void signOut()}
              />
              <Button
                variant="secondary"
                label={t('profile.cancel')}
                onPress={() => setUnsent(null)}
              />
            </View>
          ) : (
            <Button
              label={signingOut ? t('profile.signingOut') : t('profile.signOut')}
              disabled={signingOut}
              onPress={() => void requestSignOut()}
            />
          )}
        </Section>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 16, paddingBottom: 120 },
  title: { fontSize: 24, fontWeight: '700' },
  section: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '600' },
  group: { gap: 8 },
  value: { fontSize: 17, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switch: { minWidth: 44, minHeight: 44 },
  flex: { flex: 1 },
  sheet: { flex: 1 },
  sheetClose: { padding: 16 },
});

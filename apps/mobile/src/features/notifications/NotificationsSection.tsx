import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { Button, Notice, useMe } from '@/features/auth';
import { usePreferences } from '@/providers/preferences';

import {
  fetchPreferences,
  updatePreferences,
  type NotificationPreferences,
  type PreferencesPatch,
} from './client';
import { useRegistrationStatus } from './registration';

export const PREFERENCES_QUERY_KEY = ['notifications', 'preferences'] as const;

type Permission = 'unknown' | 'granted' | 'denied' | 'undetermined';

/** The phone's permission, read again whenever the app comes back from the phone's settings. */
function usePermission(): Permission {
  const [permission, setPermission] = useState<Permission>('unknown');
  useEffect(() => {
    let active = true;
    function read(): void {
      Notifications.getPermissionsAsync()
        .then((result) => {
          if (!active) return;
          if (result.granted) setPermission('granted');
          else setPermission(result.status === 'denied' ? 'denied' : 'undetermined');
        })
        .catch(() => active && setPermission('unknown'));
    }
    read();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return permission;
}

const TOPICS = ['alerts_saved_trails', 'trip_plan', 'community_replies', 'product_news'] as const;
const CHANNELS = ['push', 'email'] as const;

function Toggle({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled: boolean;
  onChange(next: boolean): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.row}>
      <Text style={[styles.flex, { color: palette.text, fontSize: 16 }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: palette.brand, false: palette['border-strong'] }}
        style={styles.switch}
      />
    </View>
  );
}

function PreferencesForm(): ReactNode {
  const t = useTranslations('mobile-notifications');
  const client = useQueryClient();
  const query = useQuery({ queryKey: PREFERENCES_QUERY_KEY, queryFn: fetchPreferences });
  const mutation = useMutation({
    mutationFn: (patch: PreferencesPatch) => updatePreferences(patch),
    onSuccess: (data: NotificationPreferences) => client.setQueryData(PREFERENCES_QUERY_KEY, data),
  });

  if (query.isPending) return <Notice tone="info">{t('preferences.loading')}</Notice>;
  if (query.isError) {
    return (
      <View style={styles.group}>
        <Notice tone="error">{t('preferences.loadFailed')}</Notice>
        <Button
          variant="secondary"
          label={t('preferences.retry')}
          onPress={() => void query.refetch()}
        />
      </View>
    );
  }
  const prefs = query.data;
  return (
    <View style={styles.group}>
      {TOPICS.map((topic) => (
        <Toggle
          key={topic}
          label={t(`preferences.${topic}`)}
          value={prefs[topic]}
          disabled={mutation.isPending}
          onChange={(next) => mutation.mutate({ [topic]: next })}
        />
      ))}
      {CHANNELS.map((channel) => (
        <Toggle
          key={channel}
          label={t(`preferences.channels.${channel}`)}
          value={prefs.channels[channel]}
          disabled={mutation.isPending}
          onChange={(next) => mutation.mutate({ channels: { [channel]: next } })}
        />
      ))}
      {mutation.isError ? <Notice tone="error">{t('preferences.saveFailed')}</Notice> : null}
    </View>
  );
}

/**
 * The notifications part of the profile: says when the phone blocks notifications (with a link
 * to the phone's settings), shows a failed registration, and lets a signed-in user choose what
 * to receive.
 */
export function NotificationsSection(): ReactNode {
  const t = useTranslations('mobile-notifications');
  const { palette } = usePreferences();
  const permission = usePermission();
  const registration = useRegistrationStatus();
  const me = useMe();
  const [settingsFailed, setSettingsFailed] = useState(false);

  async function openSettings(): Promise<void> {
    setSettingsFailed(false);
    try {
      await Linking.openSettings();
    } catch {
      setSettingsFailed(true);
    }
  }

  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {t('profile.title')}
      </Text>
      {permission === 'denied' ? (
        <View style={styles.group}>
          <Notice tone="info">{t('profile.disabledInSettings')}</Notice>
          <Button
            variant="link"
            label={t('profile.openSettings')}
            onPress={() => void openSettings()}
          />
          {settingsFailed ? <Notice tone="error">{t('profile.openSettingsFailed')}</Notice> : null}
        </View>
      ) : null}
      {permission === 'granted' && registration === 'failed' ? (
        <Notice tone="error">{t('profile.registrationFailed')}</Notice>
      ) : null}
      {permission === 'granted' && registration === 'not_configured' ? (
        <Notice tone="error">{t('profile.notConfigured')}</Notice>
      ) : null}
      {me.data ? <PreferencesForm /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switch: { minWidth: 44, minHeight: 44 },
  flex: { flex: 1 },
});

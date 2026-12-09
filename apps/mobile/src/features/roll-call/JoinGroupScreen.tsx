import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { useTranslations } from 'use-intl';

import { ApiError } from '@/lib/api';
import { usePreferences } from '@/providers/preferences';

import { Button } from '../recording/ui';
import { joinGroup } from './api';
import { saveGroup } from './store';
import { Body, Field, Notice, Title, styles } from './ui';

export function errorKey(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.code === 'invite_expired' || cause.status === 410) return 'invite_expired';
    if (cause.code === 'group_full') return 'group_full';
    if (cause.status === 401) return 'unauthorized';
  }
  return 'failed';
}

/** The code can come from a link (`?token=`) or be pasted. */
export function JoinGroupScreen(): ReactNode {
  const t = useTranslations('mobile-roll-call');
  const { palette } = usePreferences();
  const params = useLocalSearchParams<{ token?: string }>();
  const [token, setToken] = useState(typeof params.token === 'string' ? params.token : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(): Promise<void> {
    setError(null);
    if (token.trim() === '') return setError('tokenRequired');
    setBusy(true);
    try {
      const group = await joinGroup(token.trim());
      await saveGroup(group);
      router.replace(`/group/${encodeURIComponent(group.id)}` as never);
    } catch (cause) {
      setError(errorKey(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Title>{t('screens.join')}</Title>
      <Body muted>{t('join.intro')}</Body>
      <Field label={t('join.token')} value={token} onChangeText={setToken} autoCapitalize="none" />
      {error ? <Notice kind="error" prefix="!">{t(`errors.${error}`)}</Notice> : null}
      <Button label={t('join.submit')} onPress={() => void submit()} disabled={busy} />
    </ScrollView>
  );
}

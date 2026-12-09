import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

export default function GroupLayout(): ReactNode {
  const t = useTranslations('mobile-roll-call');
  const { palette } = usePreferences();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
        contentStyle: { backgroundColor: palette.bg },
      }}
    >
      <Stack.Screen name="index" options={{ title: t('screens.list') }} />
      <Stack.Screen name="new" options={{ title: t('screens.new') }} />
      <Stack.Screen name="join" options={{ title: t('screens.join') }} />
      <Stack.Screen name="[id]/index" options={{ title: t('screens.detail') }} />
      <Stack.Screen name="[id]/roll-call" options={{ title: t('screens.rollCall') }} />
    </Stack>
  );
}

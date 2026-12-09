import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { OfflineBanner } from '@/components/OfflineBanner';
import { AppProviders } from '@/providers/AppProviders';
import { usePreferences } from '@/providers/preferences';

function Shell(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette, theme } = usePreferences();
  const insets = useSafeAreaInsets();
  const title = (key: string): string => t(`screens.${key}`);
  return (
    <View style={{ flex: 1, backgroundColor: palette.bg, paddingTop: insets.top }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <OfflineBanner />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.surface },
          headerTintColor: palette.text,
          contentStyle: { backgroundColor: palette.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="trail/[slug]" options={{ title: title('trail') }} />
        <Stack.Screen name="navigate" options={{ title: title('navigate') }} />
        <Stack.Screen name="group" options={{ headerShown: false }} />
        <Stack.Screen
          name="emergency"
          options={{ title: title('emergency'), presentation: 'modal' }}
        />
        <Stack.Screen name="offline" options={{ title: title('offline') }} />
        <Stack.Screen name="login" options={{ title: title('login') }} />
        <Stack.Screen name="live-share" options={{ title: title('liveShare') }} />
        <Stack.Screen name="activities/index" options={{ title: title('activities') }} />
      </Stack>
    </View>
  );
}

export default function RootLayout(): ReactNode {
  return (
    <AppProviders>
      <Shell />
    </AppProviders>
  );
}

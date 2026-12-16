import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useMemo } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { OfflineBanner } from '@/components/OfflineBanner';
import { FONTS } from '@/components/ui/Text';
import { LiveShareBanner } from '@/features/live-share';
import { AppProviders } from '@/providers/AppProviders';
import { usePreferences } from '@/providers/preferences';
import { AppSync } from '@/sync/context';

function Shell(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette, theme } = usePreferences();
  const insets = useSafeAreaInsets();
  // The live-share screen shows its own banner; elsewhere the banner stays visible while sharing.
  const onLiveShareScreen = usePathname() === '/live-share';
  const title = (key: string): string => t(`screens.${key}`);
  // The navigation (tabs, stack, headers) in the app's theme: without it React Navigation kept its
  // own light theme, so in dark mode the screens had a white background under light text (#1315).
  const navTheme = useMemo(() => {
    const base = theme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: theme === 'dark',
      // Headers and tab labels in the web's font too.
      fonts: {
        regular: { fontFamily: 'Quicksand_500Medium', fontWeight: 'normal' as const },
        medium: { fontFamily: 'Quicksand_600SemiBold', fontWeight: 'normal' as const },
        bold: { fontFamily: 'Quicksand_700Bold', fontWeight: 'normal' as const },
        heavy: { fontFamily: 'Quicksand_700Bold', fontWeight: 'normal' as const },
      },
      colors: {
        ...base.colors,
        primary: palette.brand,
        background: palette.bg,
        card: palette.surface,
        text: palette.text,
        border: palette.border,
        notification: palette['critical-strong'],
      },
    };
  }, [theme, palette]);
  return (
    <ThemeProvider value={navTheme}>
      <View style={{ flex: 1, backgroundColor: palette.bg, paddingTop: insets.top }}>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <OfflineBanner />
        {onLiveShareScreen ? null : <LiveShareBanner />}
        <Stack
          screenOptions={{
            // The shell already pads below the status bar: without this the header added the
            // inset again, an empty white band above the title (#1354).
            headerStatusBarHeight: 0,
            headerStyle: { backgroundColor: palette.bg },
            headerShadowVisible: false,
            headerTitleStyle: { fontFamily: 'Quicksand_700Bold', fontSize: 18 },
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
          {/* The page has its own heading; the header keeps only the back arrow. */}
          <Stack.Screen name="login" options={{ title: title('login'), headerTitle: '' }} />
          <Stack.Screen name="live-share" options={{ title: title('liveShare') }} />
          <Stack.Screen name="activities/index" options={{ title: title('activities') }} />
          <Stack.Screen name="record" options={{ title: title('record') }} />
          <Stack.Screen name="saved" options={{ title: title('saved') }} />
          <Stack.Screen name="trip-plans" options={{ title: title('tripPlans') }} />
        </Stack>
      </View>
    </ThemeProvider>
  );
}

export default function RootLayout(): ReactNode {
  // The web's font. Until it loads the splash screen stays up; if it fails, the system font is used.
  const [fontsLoaded, fontError] = useFonts(FONTS);
  if (!fontsLoaded && !fontError) return null;
  return (
    <AppProviders>
      <AppSync>
        <Shell />
      </AppSync>
    </AppProviders>
  );
}

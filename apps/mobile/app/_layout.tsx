import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useMemo } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { OfflineBanner } from '@/components/OfflineBanner';
import { FONTS } from '@/components/ui/Text';
import { BelowStatusBar } from '@/lib/insets';
import { AppProviders } from '@/providers/AppProviders';
import { usePreferences } from '@/providers/preferences';
import { AppSync } from '@/sync/context';

function Shell(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette, theme } = usePreferences();
  const insets = useSafeAreaInsets();
  const more = useTranslations('mobile-more');
  const title = (key: string): string => t(`screens.${key}`);
  const page = (key: string): string => more(`screens.${key}`);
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
        {/* While sharing, a dot pulses on the Safety tab instead of a banner on every screen (#1483). */}
        <BelowStatusBar>
          <Stack
            screenOptions={{
              // The shell already pads below the status bar. `headerStatusBarHeight` alone did not
              // stop the native header from adding it again (#1354); `BelowStatusBar` sets the top
              // inset to 0 under the shell, so the title sits right under the status bar (#1483).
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
            <Stack.Screen name="signal" options={{ title: page('signal') }} />
            {/* The pages the web has (#1483). */}
            <Stack.Screen name="peaks" options={{ title: page('peaks') }} />
            <Stack.Screen name="tours/index" options={{ title: page('tours') }} />
            <Stack.Screen name="tours/mine" options={{ title: page('myTours') }} />
            <Stack.Screen name="tours/[id]" options={{ title: page('tour') }} />
            <Stack.Screen name="favorites" options={{ title: page('favorites') }} />
            <Stack.Screen name="dashboard" options={{ title: page('dashboard') }} />
            <Stack.Screen name="news" options={{ title: page('news') }} />
            <Stack.Screen name="community/index" options={{ title: page('community') }} />
            <Stack.Screen name="community/[id]" options={{ title: page('conversation') }} />
            <Stack.Screen name="notifications" options={{ title: page('notifications') }} />
            <Stack.Screen name="alerts" options={{ title: page('alerts') }} />
            <Stack.Screen name="events" options={{ title: page('events') }} />
            <Stack.Screen name="guides" options={{ title: page('guides') }} />
            <Stack.Screen name="gear/index" options={{ title: page('gear') }} />
            <Stack.Screen name="gear/[id]" options={{ title: page('gearList') }} />
            <Stack.Screen name="learn/index" options={{ title: page('learn') }} />
            <Stack.Screen name="learn/[slug]" options={{ title: page('guide') }} />
            <Stack.Screen name="tutorials" options={{ title: page('tutorials') }} />
            <Stack.Screen name="help" options={{ title: page('help') }} />
            <Stack.Screen name="start" options={{ title: page('start') }} />
            <Stack.Screen name="planner" options={{ title: page('planner') }} />
            <Stack.Screen name="admin" options={{ title: page('admin') }} />
          </Stack>
        </BelowStatusBar>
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

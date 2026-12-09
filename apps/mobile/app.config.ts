import type { ConfigContext, ExpoConfig } from 'expo/config';

import packageJson from './package.json';

// EAS values come from the environment (set by a person, see docs/mobil/publicare.md); never hardcoded.
// An empty or missing variable leaves the value out instead of inventing one.
const fromEnv = (name: string): string | undefined => process.env[name]?.trim() || undefined;

export default ({ config }: ConfigContext): ExpoConfig => {
  const projectId = fromEnv('EAS_PROJECT_ID');
  const updatesUrl = fromEnv('EAS_UPDATE_URL');

  return {
    ...config,
    name: 'Montaro',
    slug: 'montaro',
    scheme: 'montaro',
    version: packageJson.version,
    // A published update reaches only builds of the same app version.
    runtimeVersion: { policy: 'appVersion' },
    ...(updatesUrl ? { updates: { url: updatesUrl } } : {}),
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    // Texts of the permission dialogs, one file per language (iOS Info.plist strings).
    locales: {
      ro: './locales/ro.json',
      en: './locales/en.json',
    },
    ios: {
      bundleIdentifier: 'ro.montaro.app',
      supportsTablet: false,
      usesAppleSignIn: true,
      infoPlist: {
        UIBackgroundModes: ['location', 'fetch', 'remote-notification'],
        NSLocationWhenInUseUsageDescription:
          'Montaro folosește locația ta pentru a-ți arăta poziția pe hartă.',
        NSLocationAlwaysAndWhenInUseUsageDescription:
          'Montaro folosește locația în fundal doar cât înregistrezi o activitate.',
        NSCameraUsageDescription:
          'Montaro folosește camera pentru lanternă, coduri QR și fotografii.',
        NSPhotoLibraryUsageDescription:
          'Montaro îți arată fotografiile pe care alegi să le atașezi.',
      },
    },
    android: {
      package: 'ro.montaro.app',
      permissions: [
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'ACCESS_BACKGROUND_LOCATION',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_LOCATION',
        'POST_NOTIFICATIONS',
        'VIBRATE',
        'CAMERA',
        'READ_MEDIA_IMAGES',
        // Health Connect: write only (exercise sessions and their routes), nothing is read.
        'android.permission.health.WRITE_EXERCISE',
        'android.permission.health.WRITE_EXERCISE_ROUTE',
      ],
    },
    plugins: [
      'expo-router',
      [
        'expo-location',
        {
          isAndroidBackgroundLocationEnabled: true,
          isAndroidForegroundServiceEnabled: true,
          isIosBackgroundLocationEnabled: true,
          locationAlwaysAndWhenInUsePermission:
            'Montaro folosește locația în fundal doar cât înregistrezi o activitate.',
          locationWhenInUsePermission:
            'Montaro folosește locația ta pentru a-ți arăta poziția pe hartă.',
        },
      ],
      'expo-task-manager',
      'expo-notifications',
      'expo-sqlite',
      'expo-secure-store',
      'expo-apple-authentication',
      [
        'expo-camera',
        {
          cameraPermission: 'Montaro folosește camera pentru lanternă, coduri QR și fotografii.',
          recordAudioAndroid: false,
        },
      ],
      'expo-localization',
      'expo-brightness',
      '@maplibre/maplibre-react-native',
      [
        // Apple Health: write only (workouts and routes), nothing is read; no background delivery.
        '@kingstinct/react-native-healthkit',
        {
          NSHealthShareUsageDescription:
            'Montaro salvează turele tale ca antrenamente în Apple Health, doar dacă activezi opțiunea.',
          NSHealthUpdateUsageDescription:
            'Montaro salvează turele tale ca antrenamente în Apple Health, doar dacă activezi opțiunea.',
          background: false,
        },
      ],
      // Health Connect (Android): the plugin adds the permissions rationale entries that Health
      // Connect requires (intent filter up to Android 13, activity alias from Android 14).
      'react-native-health-connect',
    ],
    experiments: { typedRoutes: true },
    extra: {
      apiUrl: process.env.EXPO_PUBLIC_API_URL,
      ...(projectId ? { eas: { projectId } } : {}),
    },
  };
};

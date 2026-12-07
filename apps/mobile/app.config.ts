import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Montaro',
  slug: 'montaro',
  scheme: 'montaro',
  version: '0.1.0',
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
    infoPlist: {
      UIBackgroundModes: ['location', 'fetch', 'remote-notification'],
      NSLocationWhenInUseUsageDescription:
        'Montaro folosește locația ta pentru a-ți arăta poziția pe hartă.',
      NSLocationAlwaysAndWhenInUseUsageDescription:
        'Montaro folosește locația în fundal doar cât înregistrezi o activitate.',
      NSCameraUsageDescription:
        'Montaro folosește camera pentru lanternă, coduri QR și fotografii.',
      NSPhotoLibraryUsageDescription: 'Montaro îți arată fotografiile pe care alegi să le atașezi.',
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
  ],
  experiments: { typedRoutes: true },
  extra: { apiUrl: process.env.EXPO_PUBLIC_API_URL },
});

import { Platform } from 'react-native';

/**
 * RevenueCat public SDK keys (one per store), read from the build configuration. They are public
 * by design, but still never written in the code: without one the subscription is shown as not
 * configured, never as bought.
 */
export function revenueCatKey(): string | null {
  const key =
    Platform.OS === 'ios'
      ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
      : Platform.OS === 'android'
        ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
        : undefined;
  return key && key.trim() ? key.trim() : null;
}

/** Where a store subscription is managed or cancelled; Montaro cannot cancel it itself. */
export const STORE_MANAGE_URLS: Record<string, string> = {
  app_store: 'https://apps.apple.com/account/subscriptions',
  play_store: 'https://play.google.com/store/account/subscriptions',
};

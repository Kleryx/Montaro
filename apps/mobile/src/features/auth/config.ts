import type { Locale } from '@/lib/i18n';

/** Address of the Montaro website; password reset, data export and account deletion live there. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

/** Version of the Terms the user accepts at registration; must match the website's. */
export const TERMS_VERSION = '1';

/** Google OAuth client ids; a missing id for the current platform means Google is not configured. */
export const GOOGLE_CLIENT_IDS = {
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
};

/** A page of the website in the given language (Romanian has no prefix). */
export function webUrl(path: string, locale: Locale): string {
  return `${WEB_URL}${locale === 'ro' ? '' : `/${locale}`}${path}`;
}

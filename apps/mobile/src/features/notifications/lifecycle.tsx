import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useTranslations } from 'use-intl';

import { useMe } from '@/features/auth';
import { usePreferences } from '@/providers/preferences';

import { ANDROID_CHANNELS } from './config';
import { resolveNotificationUrl } from './links';
import { registerPushDevice } from './registration';

type ChannelNames = { alerts: string; general: string };

/** Creates the two Android channels; other platforms have none. */
export async function setupAndroidChannels(
  names: ChannelNames,
  platform: string = Platform.OS,
): Promise<void> {
  if (platform !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNELS.alerts, {
    name: names.alerts,
    importance: Notifications.AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNELS.general, {
    name: names.general,
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/**
 * Keeps push notifications in step with the session: registers the device after sign-in (only
 * if the user already allowed notifications; it never asks), creates the Android channels and
 * opens the screen a tapped notification points to. Render it once, inside the app providers.
 */
export function NotificationsLifecycle(): ReactNode {
  const t = useTranslations('mobile-notifications');
  const alertsName = t('channels.alerts');
  const generalName = t('channels.general');
  const router = useRouter();
  const { locale } = usePreferences();
  const me = useMe();
  const userId = me.data?.id ?? null;
  const routerRef = useRef(router);
  routerRef.current = router;

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  }, []);

  useEffect(() => {
    void setupAndroidChannels({ alerts: alertsName, general: generalName }).catch(() => undefined);
  }, [alertsName, generalName]);

  useEffect(() => {
    if (userId) void registerPushDevice(locale);
  }, [userId, locale]);

  useEffect(() => {
    function open(response: Notifications.NotificationResponse): void {
      const target = resolveNotificationUrl(response.notification.request.content.data?.url);
      if (!target) return;
      if (target.kind === 'app') routerRef.current.push(target.path as Href);
      else void Linking.openURL(target.url).catch(() => undefined);
    }
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      Notifications.clearLastNotificationResponse();
      open(last);
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, []);

  return null;
}

import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { Button, Notice, useMe, webUrl } from '../auth';
import { ENTITLEMENTS_QUERY_KEY, fetchEntitlements, syncStoreSubscription } from './api';
import { revenueCatKey, STORE_MANAGE_URLS } from './config';
import { buy, plusOffers, restore, signInStoreUser, type PlusOffer } from './purchases';

const OFFERS_QUERY_KEY = ['billing', 'store-offers'] as const;

/**
 * Profile section: the user's plan, Montaro Plus bought in the App Store or Google Play (through
 * RevenueCat), "Restore purchases" and where to manage the subscription. Safety and navigation
 * never depend on it.
 */
export function SubscriptionSection(): ReactNode {
  const t = useTranslations('mobile-billing');
  const format = useFormatter();
  const { palette, locale } = usePreferences();
  const me = useMe();
  const queryClient = useQueryClient();
  const userId = me.data?.id ?? null;
  const storeKey = revenueCatKey();

  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(
    null,
  );

  const entitlements = useQuery({
    queryKey: [...ENTITLEMENTS_QUERY_KEY, userId],
    queryFn: ({ signal }) => fetchEntitlements(signal),
    enabled: Boolean(userId),
  });
  const free = entitlements.data?.plan === 'free';
  const offers = useQuery({
    queryKey: [...OFFERS_QUERY_KEY, userId],
    queryFn: async () => {
      await signInStoreUser(userId as string);
      return plusOffers();
    },
    enabled: Boolean(userId && storeKey && free),
  });

  if (!userId) return null;

  async function refreshAfterStore(successText: string, emptyText: string): Promise<void> {
    const store = await syncStoreSubscription();
    await queryClient.invalidateQueries({ queryKey: ENTITLEMENTS_QUERY_KEY });
    setMessage(
      store.active ? { tone: 'info', text: successText } : { tone: 'info', text: emptyText },
    );
  }

  async function purchase(offer: PlusOffer): Promise<void> {
    setBusy('buy');
    setMessage(null);
    try {
      await signInStoreUser(userId as string);
      const bought = await buy(offer.pkg);
      if (bought) await refreshAfterStore(t('purchase.done'), t('purchase.pending'));
    } catch {
      setMessage({ tone: 'error', text: t('purchase.failed') });
    } finally {
      setBusy(null);
    }
  }

  async function restorePurchases(): Promise<void> {
    setBusy('restore');
    setMessage(null);
    try {
      await signInStoreUser(userId as string);
      await restore();
      await refreshAfterStore(t('restore.done'), t('restore.nothing'));
    } catch {
      setMessage({ tone: 'error', text: t('restore.failed') });
    } finally {
      setBusy(null);
    }
  }

  async function open(url: string): Promise<void> {
    setMessage(null);
    try {
      await Linking.openURL(url);
    } catch {
      setMessage({ tone: 'error', text: t('errors.openLink') });
    }
  }

  let content: ReactNode;
  if (entitlements.isPending) {
    content = <Text style={{ color: palette['text-muted'] }}>{t('status.loading')}</Text>;
  } else if (entitlements.isError || !entitlements.data) {
    content = (
      <View style={styles.group}>
        <Notice tone="error">{t('status.loadFailed')}</Notice>
        <Button
          variant="secondary"
          label={t('status.retry')}
          onPress={() => void entitlements.refetch()}
        />
      </View>
    );
  } else if (!free) {
    const { valid_until: until, source } = entitlements.data;
    const manageUrl = source ? STORE_MANAGE_URLS[source] : undefined;
    content = (
      <View style={styles.group}>
        <Text style={[styles.value, { color: palette.text }]}>
          {until
            ? t('status.plusUntil', {
                date: format.dateTime(new Date(until), { dateStyle: 'long' }),
              })
            : t('status.plus')}
        </Text>
        {source === 'stripe' ? (
          <>
            <Text style={{ color: palette['text-muted'] }}>{t('manage.web')}</Text>
            <Button
              variant="secondary"
              label={t('manage.openWeb')}
              onPress={() => void open(webUrl('/account/billing', locale))}
            />
          </>
        ) : manageUrl ? (
          <>
            <Text style={{ color: palette['text-muted'] }}>
              {t(source === 'app_store' ? 'manage.appStore' : 'manage.playStore')}
            </Text>
            <Button
              variant="secondary"
              label={t('manage.openStore')}
              onPress={() => void open(manageUrl)}
            />
            <Text style={{ color: palette['text-muted'] }}>{t('manage.deleteNote')}</Text>
          </>
        ) : null}
      </View>
    );
  } else if (!storeKey) {
    content = <Notice tone="info">{t('store.notConfigured')}</Notice>;
  } else if (offers.isPending) {
    content = <Text style={{ color: palette['text-muted'] }}>{t('store.loading')}</Text>;
  } else if (offers.isError) {
    content = (
      <View style={styles.group}>
        <Notice tone="error">{t('store.loadFailed')}</Notice>
        <Button variant="secondary" label={t('status.retry')} onPress={() => void offers.refetch()} />
      </View>
    );
  } else if (offers.data.length === 0) {
    content = <Notice tone="info">{t('store.empty')}</Notice>;
  } else {
    content = (
      <View style={styles.group}>
        <Text style={{ color: palette.text }}>{t('store.intro')}</Text>
        {offers.data.map((offer) => (
          <Button
            key={offer.pkg.identifier}
            label={t(offer.interval === 'month' ? 'store.monthly' : 'store.yearly', {
              price: offer.price,
            })}
            disabled={busy !== null}
            onPress={() => void purchase(offer)}
          />
        ))}
        <Text style={{ color: palette['text-muted'] }}>{t('store.terms')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {t('title')}
      </Text>
      {content}
      <Text style={{ color: palette['text-muted'] }}>{t('safetyFree')}</Text>
      {storeKey && entitlements.data ? (
        <Button
          variant="link"
          label={busy === 'restore' ? t('restore.running') : t('restore.button')}
          disabled={busy !== null}
          onPress={() => void restorePurchases()}
        />
      ) : null}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '600' },
  value: { fontSize: 17, fontWeight: '600' },
});

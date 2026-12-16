'use client';

import { Button, Callout, Skeleton, Switch } from '@montaro/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import {
  fetchPreferences,
  type Preferences,
  preferencesKey,
  updatePreferences,
} from '@/features/notifications/api';

import { accountErrorKey } from './errors';

const TOPICS = [
  'alerts_saved_trails',
  'trip_plan',
  'community_replies',
  'achievements',
  'product_news',
] as const;
const CHANNELS = ['in_app', 'push', 'email'] as const;

function Form({ initial }: { initial: Preferences }) {
  const t = useTranslations('account');
  const queryClient = useQueryClient();
  const [prefs, setPrefs] = useState(initial);
  const [alert, setAlert] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAlert(null);
    setSaved(false);
    setPending(true);
    try {
      const updated = await updatePreferences(prefs);
      queryClient.setQueryData(preferencesKey, updated);
      setPrefs(updated);
      setSaved(true);
    } catch (failure) {
      setAlert(t(`errors.${accountErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-md flex-col gap-4">
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {saved ? <Callout title={t('notifications.saved')} /> : null}
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-lg font-semibold">{t('notifications.topics')}</legend>
        {TOPICS.map((topic) => (
          <Switch
            key={topic}
            label={t(`notifications.${topic}`)}
            checked={prefs[topic]}
            onCheckedChange={(checked) => setPrefs({ ...prefs, [topic]: checked })}
          />
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-lg font-semibold">{t('notifications.channelsTitle')}</legend>
        {CHANNELS.map((channel) => (
          <Switch
            key={channel}
            label={t(`notifications.${channel}`)}
            checked={prefs.channels[channel]}
            onCheckedChange={(checked) =>
              setPrefs({ ...prefs, channels: { ...prefs.channels, [channel]: checked } })
            }
          />
        ))}
        <p className="text-sm text-text-muted">{t('notifications.inAppHint')}</p>
      </fieldset>
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t('states.saving') : t('notifications.save')}
      </Button>
    </form>
  );
}

/** `/account/notifications`: which notifications arrive and on which channels. */
export function NotificationsForm() {
  const t = useTranslations('account');
  const prefs = useQuery({
    queryKey: preferencesKey,
    queryFn: ({ signal }) => fetchPreferences(signal),
  });
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t('notifications.title')}</h1>
      <p>{t('notifications.intro')}</p>
      {prefs.isPending ? <Skeleton className="h-40" label={t('notifications.loading')} /> : null}
      {prefs.isError ? (
        <Callout variant="critical" title={t('notifications.loadError')}>
          {t(`errors.${accountErrorKey(prefs.error)}`)}
        </Callout>
      ) : null}
      {prefs.isSuccess ? <Form initial={prefs.data} /> : null}
    </section>
  );
}

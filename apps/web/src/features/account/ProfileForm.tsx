'use client';

import { Button, Callout, Input, SegmentedControl } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { Achievements } from '@/features/peaks/Achievements';

import { useAccountMe } from './AccountGate';
import { AvatarPicker } from './AvatarPicker';
import { accountMeKey, updateProfile } from './client';
import { accountErrorKey } from './errors';
import { type AccountMe, fieldErrors, profileSchema } from './schemas';

function Form({ me }: { me: AccountMe }) {
  const t = useTranslations('account');
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(me.display_name);
  const [locale, setLocale] = useState<'ro' | 'en'>(me.locale);
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = profileSchema.safeParse({ display_name: displayName });
    const message = fieldErrors<'display_name'>(parsed).display_name;
    setError(message ? t(`validation.${message}`) : undefined);
    setAlert(null);
    setSaved(false);
    if (!parsed.success) return;
    setPending(true);
    try {
      const updated = await updateProfile({ display_name: parsed.data.display_name, locale });
      queryClient.setQueryData(accountMeKey, updated);
      // The header shows the name from the shared session query.
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      setSaved(true);
    } catch (failure) {
      setAlert(t(`errors.${accountErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex max-w-md flex-col gap-4">
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {saved ? <Callout title={t('profile.saved')} /> : null}
      <Input
        label={t('profile.displayName')}
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        error={error}
        autoComplete="nickname"
      />
      <div className="flex flex-col gap-1">
        <span aria-hidden="true" className="text-sm font-medium text-text">
          {t('profile.language')}
        </span>
        <SegmentedControl
          label={t('profile.language')}
          value={locale}
          onValueChange={(value) => setLocale(value === 'en' ? 'en' : 'ro')}
          options={[
            { value: 'ro', label: t('profile.languages.ro') },
            { value: 'en', label: t('profile.languages.en') },
          ]}
          className="self-start"
        />
        <span className="text-sm text-text-muted">{t('profile.languageHint')}</span>
      </div>
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t('states.saving') : t('profile.save')}
      </Button>
    </form>
  );
}

/** `/account`: display name and language. */
export function ProfileForm() {
  const t = useTranslations('account');
  const me = useAccountMe();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t('profile.title')}</h1>
      {me.data ? <Form me={me.data} /> : null}
      <AvatarPicker />
      <Achievements />
    </section>
  );
}

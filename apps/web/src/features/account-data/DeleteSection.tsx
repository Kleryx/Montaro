'use client';

import { Button, Callout, Checkbox, Dialog, Input } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { accountMeKey } from '@/features/account/client';
import { useAccountMe } from '@/features/account/AccountGate';
import { Link } from '@/i18n/navigation';

import { cancelDeletion, deleteAccount } from './client';
import { accountDataErrorKey } from './errors';

type FieldKey = 'password_required' | 'email_required' | 'acknowledge_required';

function ConfirmForm({
  withPassword,
  onDone,
  onCancel,
}: {
  withPassword: boolean;
  onDone: (scheduledAt: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('account-data');
  const [secret, setSecret] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [errors, setErrors] = useState<{ secret?: FieldKey; acknowledge?: FieldKey }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: { secret?: FieldKey; acknowledge?: FieldKey } = {};
    if (!secret.trim()) found.secret = withPassword ? 'password_required' : 'email_required';
    if (!acknowledged) found.acknowledge = 'acknowledge_required';
    setErrors(found);
    setAlert(null);
    if (found.secret || found.acknowledge) return;
    setPending(true);
    try {
      const result = await deleteAccount(
        withPassword ? { password: secret } : { confirm_email: secret.trim() },
      );
      onDone(result.scheduled_deletion_at);
    } catch (failure) {
      const key = accountDataErrorKey(failure);
      // Without a password, a wrong answer means the typed address is not the account's.
      setAlert(
        t(
          `errors.${key === 'invalid_credentials' && !withPassword ? 'invalid_confirm_email' : key}`,
        ),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {withPassword ? (
        <Input
          type="password"
          label={t('delete.password')}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          error={errors.secret ? t(`delete.validation.${errors.secret}`) : undefined}
          autoComplete="current-password"
        />
      ) : (
        <Input
          type="email"
          label={t('delete.confirmEmail')}
          hint={t('delete.confirmEmailHint')}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          error={errors.secret ? t(`delete.validation.${errors.secret}`) : undefined}
          autoComplete="email"
        />
      )}
      <div className="flex flex-col gap-1">
        <Checkbox
          label={t('delete.acknowledge')}
          checked={acknowledged}
          onCheckedChange={(checked) => setAcknowledged(checked === true)}
          aria-invalid={errors.acknowledge ? true : undefined}
        />
        {errors.acknowledge ? (
          <p role="alert" className="text-sm text-critical-text">
            {t(`delete.validation.${errors.acknowledge}`)}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? t('delete.submitting') : t('delete.submit')}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          {t('delete.cancel')}
        </Button>
      </div>
    </form>
  );
}

export function DeleteSection() {
  const t = useTranslations('account-data');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const me = useAccountMe();
  const [open, setOpen] = useState(false);
  // Set right after a successful request: every session was just revoked.
  const [justScheduled, setJustScheduled] = useState<string | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [undone, setUndone] = useState(false);

  const scheduledAt = justScheduled ?? me.data?.deletion_scheduled_at ?? null;
  const withPassword = me.data?.has_password !== false;
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'long' });

  async function undo() {
    setAlert(null);
    setUndoing(true);
    try {
      await cancelDeletion();
      setUndone(true);
      await queryClient.invalidateQueries({ queryKey: accountMeKey });
    } catch (failure) {
      setAlert(t(`errors.${accountDataErrorKey(failure)}`));
    } finally {
      setUndoing(false);
    }
  }

  return (
    <section aria-labelledby="delete-title" className="flex flex-col gap-4">
      <h2 id="delete-title" className="text-xl font-semibold">
        {t('delete.title')}
      </h2>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {undone && !scheduledAt ? <Callout title={t('delete.undone')} /> : null}
      {scheduledAt ? (
        <Callout variant="warning" title={t('delete.scheduledTitle')}>
          <p>{t('delete.scheduledAt', { date: when(scheduledAt) })}</p>
          {justScheduled ? (
            <>
              <p>{t('delete.scheduledSignedOut')}</p>
              <Button asChild variant="secondary" className="mt-3">
                <Link href="/login">{t('delete.logIn')}</Link>
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              onClick={undo}
              disabled={undoing}
            >
              {undoing ? t('delete.undoing') : t('delete.undo')}
            </Button>
          )}
        </Callout>
      ) : (
        <>
          <p>{t('delete.explanation')}</p>
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={t('delete.dialogTitle')}
            description={t('delete.dialogDescription')}
            closeLabel={t('close')}
            trigger={
              <Button type="button" variant="danger" className="self-start" disabled={me.isPending}>
                {t('delete.open')}
              </Button>
            }
          >
            <ConfirmForm
              withPassword={withPassword}
              onCancel={() => setOpen(false)}
              onDone={(at) => {
                setJustScheduled(at);
                setOpen(false);
              }}
            />
          </Dialog>
        </>
      )}
    </section>
  );
}

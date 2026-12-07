'use client';

import { Badge, Button, Callout, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { useAccountMe } from './AccountGate';
import {
  accountSessionsKey,
  changeEmail,
  changePassword,
  fetchSessions,
  revokeSession,
} from './client';
import { accountErrorKey } from './errors';
import {
  type AccountMe,
  type AccountSession,
  emailWithConfirmSchema,
  emailWithPasswordSchema,
  fieldErrors,
  passwordSchema,
} from './schemas';

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function PasswordForm() {
  const t = useTranslations('account');
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<
    Partial<Record<'current_password' | 'new_password', string>>
  >({});
  const [alert, setAlert] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = passwordSchema.safeParse({ current_password: current, new_password: next });
    setErrors(fieldErrors<'current_password' | 'new_password'>(parsed));
    setAlert(null);
    setDone(false);
    if (!parsed.success) return;
    setPending(true);
    try {
      await changePassword(parsed.data);
      setCurrent('');
      setNext('');
      setDone(true);
      // The API ends the other sessions.
      await queryClient.invalidateQueries({ queryKey: accountSessionsKey });
    } catch (failure) {
      setAlert(t(`errors.${accountErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  const message = (key?: string) => (key ? t(`validation.${key}`) : undefined);
  return (
    <form onSubmit={submit} noValidate className="flex max-w-md flex-col gap-4">
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {done ? <Callout title={t('security.password.done')} /> : null}
      <Input
        type="password"
        label={t('security.password.current')}
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
        error={message(errors.current_password)}
        autoComplete="current-password"
      />
      <Input
        type="password"
        label={t('security.password.new')}
        hint={t('security.password.hint')}
        value={next}
        onChange={(event) => setNext(event.target.value)}
        error={message(errors.new_password)}
        autoComplete="new-password"
      />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t('states.saving') : t('security.password.submit')}
      </Button>
    </form>
  );
}

type EmailField = 'new_email' | 'password' | 'confirm_email';

function EmailForm({ me }: { me: AccountMe }) {
  const t = useTranslations('account');
  // Accounts created only with Google or Apple have no password to confirm with.
  const withPassword = me.has_password !== false;
  const [newEmail, setNewEmail] = useState('');
  const [secret, setSecret] = useState('');
  const [errors, setErrors] = useState<Partial<Record<EmailField, string>>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = withPassword
      ? emailWithPasswordSchema.safeParse({ new_email: newEmail, password: secret })
      : emailWithConfirmSchema.safeParse({ new_email: newEmail, confirm_email: secret });
    const found = fieldErrors<EmailField>(parsed);
    if (parsed.success && parsed.data.new_email.toLowerCase() === me.email.toLowerCase()) {
      found.new_email = 'email_same';
    }
    setErrors(found);
    setAlert(null);
    setSentTo(null);
    if (!parsed.success || found.new_email) return;
    setPending(true);
    try {
      await changeEmail(parsed.data);
      setSentTo(parsed.data.new_email);
      setNewEmail('');
      setSecret('');
    } catch (failure) {
      setAlert(t(`errors.${accountErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  const message = (key?: string) => (key ? t(`validation.${key}`) : undefined);
  return (
    <form onSubmit={submit} noValidate className="flex max-w-md flex-col gap-4">
      <p>{t('security.email.current', { email: me.email })}</p>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {sentTo ? <Callout title={t('security.email.done', { email: sentTo })} /> : null}
      <Input
        type="email"
        label={t('security.email.new')}
        value={newEmail}
        onChange={(event) => setNewEmail(event.target.value)}
        error={message(errors.new_email)}
        autoComplete="email"
      />
      {withPassword ? (
        <Input
          type="password"
          label={t('security.email.password')}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          error={message(errors.password)}
          autoComplete="current-password"
        />
      ) : (
        <Input
          type="email"
          label={t('security.email.confirmCurrent')}
          hint={t('security.email.confirmHint')}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          error={message(errors.confirm_email)}
        />
      )}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t('states.saving') : t('security.email.submit')}
      </Button>
    </form>
  );
}

function SessionRow({
  session,
  onRevoke,
  revoking,
}: {
  session: AccountSession;
  onRevoke: (id: string) => void;
  revoking: boolean;
}) {
  const t = useTranslations('account');
  const format = useFormatter();
  const device = session.user_agent || t('security.sessions.unknownDevice');
  const date = (iso: string | null) =>
    iso
      ? format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' })
      : t('states.unknown');
  return (
    <li className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <p className="font-medium break-words">
          {device}{' '}
          {session.current ? <Badge tone="brand">{t('security.sessions.current')}</Badge> : null}
        </p>
        <p className="text-sm text-text-muted">
          {t('security.sessions.created', { date: date(session.created_at) })}
        </p>
        <p className="text-sm text-text-muted">
          {t('security.sessions.lastSeen', { date: date(session.last_seen_at) })}
        </p>
      </div>
      {session.current ? null : (
        <Button
          variant="secondary"
          disabled={revoking}
          aria-label={t('security.sessions.revokeLabel', { device })}
          onClick={() => onRevoke(session.id)}
          className="self-start sm:self-center"
        >
          {t('security.sessions.revoke')}
        </Button>
      )}
    </li>
  );
}

function SessionsList() {
  const t = useTranslations('account');
  const queryClient = useQueryClient();
  const sessions = useQuery({
    queryKey: accountSessionsKey,
    queryFn: ({ signal }) => fetchSessions(signal),
  });
  const revoke = useMutation({
    mutationFn: revokeSession,
    onSuccess: (_, id) => {
      queryClient.setQueryData(
        accountSessionsKey,
        (old: { items: AccountSession[] } | undefined) =>
          old ? { items: old.items.filter((item) => item.id !== id) } : old,
      );
    },
  });

  if (sessions.isPending) {
    return <Skeleton className="h-24" label={t('security.sessions.loading')} />;
  }
  if (sessions.isError) {
    return (
      <Callout variant="critical" title={t('security.sessions.loadError')}>
        {t(`errors.${accountErrorKey(sessions.error)}`)}
      </Callout>
    );
  }
  const items = sessions.data.items;
  return (
    <div className="flex flex-col gap-2">
      <p>{t('security.sessions.intro')}</p>
      {revoke.isError ? (
        <Callout variant="critical" title={t('security.sessions.revokeError')}>
          {t(`errors.${accountErrorKey(revoke.error)}`)}
        </Callout>
      ) : null}
      <ul>
        {items.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            revoking={revoke.isPending}
            onRevoke={(id) => revoke.mutate(id)}
          />
        ))}
      </ul>
      {items.every((item) => item.current) ? <p>{t('security.sessions.empty')}</p> : null}
    </div>
  );
}

/** `/account/security`: password, e-mail, sessions and the way to two-step verification. */
export function SecurityPage() {
  const t = useTranslations('account');
  const me = useAccountMe();
  if (!me.data) return null;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t('security.title')}</h1>
      {me.data.has_password !== false ? (
        <Panel title={t('security.password.title')}>
          <PasswordForm />
        </Panel>
      ) : null}
      <Panel title={t('security.email.title')}>
        <EmailForm me={me.data} />
      </Panel>
      <Panel title={t('security.sessions.title')}>
        <SessionsList />
      </Panel>
      <Panel title={t('security.twoFactor.title')}>
        <p>
          <Badge tone={me.data.totp_enabled ? 'brand' : 'neutral'}>
            {me.data.totp_enabled
              ? t('security.twoFactor.enabled')
              : t('security.twoFactor.disabled')}
          </Badge>
        </p>
        <Link
          href="/account/security/2fa"
          className="inline-flex min-h-11 items-center self-start underline"
        >
          {t('security.twoFactor.manage')}
        </Link>
      </Panel>
    </div>
  );
}

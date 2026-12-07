'use client';

import { Badge, Button, Callout, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useId, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { accountMeKey } from '../account/client';
import { useAccountMe } from '../account/AccountGate';
import { meQueryKey } from '../auth/client';
import { disable, enable, startSetup } from './client';
import { errorKey, retryMinutes } from './errors';
import { QrCode } from './QrCode';
import { type Setup, stripSpaces, TOTP_PATTERN } from './schemas';

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function useErrorText() {
  const t = useTranslations('account-2fa');
  return (error: unknown) => t(`errors.${errorKey(error)}`, { n: retryMinutes(error) });
}

function SetupFlow({
  setup,
  onCancel,
  onEnabled,
}: {
  setup: Setup;
  onCancel: () => void;
  onEnabled: (codes: string[]) => void;
}) {
  const t = useTranslations('account-2fa');
  const errorText = useErrorText();
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAlert(null);
    const digits = stripSpaces(code);
    if (!digits) return setFieldError(t('validation.code_required'));
    if (!TOTP_PATTERN.test(digits)) return setFieldError(t('validation.code_format'));
    setFieldError(undefined);
    setPending(true);
    try {
      const result = await enable(digits);
      onEnabled(result.recovery_codes);
    } catch (failure) {
      setAlert(errorText(failure));
      setPending(false);
    }
  }

  return (
    <div className="flex max-w-md flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">{t('setup.step1')}</h3>
        <QrCode
          value={setup.otpauth_url}
          label={t('setup.qrLabel')}
          fallback={t('setup.qrTooLong')}
        />
        <div className="flex flex-col gap-1">
          <p className="font-medium">{t('setup.keyLabel')}</p>
          <p className="font-mono text-base break-all select-all" data-testid="totp-secret">
            {setup.secret}
          </p>
          <p className="text-sm text-text-muted">{t('setup.keyHint')}</p>
        </div>
        <p className="text-sm text-text-muted">{t('setup.expires')}</p>
      </div>
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold">{t('setup.step2')}</h3>
        {alert ? <Callout variant="critical" title={alert} /> : null}
        <Input
          label={t('setup.codeLabel')}
          hint={t('setup.codeHint')}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={fieldError}
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? t('setup.confirming') : t('setup.confirm')}
          </Button>
          <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
            {t('setup.cancel')}
          </Button>
        </div>
      </form>
    </div>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations('account-2fa');
  const listId = useId();
  const checkId = useId();
  const [saved, setSaved] = useState(false);
  const [missing, setMissing] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setNotice({ text: t('recovery.copied'), failed: false });
    } catch {
      setNotice({ text: t('recovery.copyError'), failed: true });
    }
  }

  function download() {
    const text = `${t('recovery.fileHeader')}\n\n${codes.join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = t('recovery.fileName');
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice({ text: t('recovery.downloaded'), failed: false });
  }

  return (
    <div className="flex max-w-md flex-col gap-4">
      <p>{t('recovery.intro')}</p>
      <ul
        id={listId}
        aria-label={t('recovery.listLabel')}
        className="grid grid-cols-1 gap-2 rounded-md border border-border p-4 font-mono sm:grid-cols-2"
      >
        {codes.map((code) => (
          <li key={code} className="select-all">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" onClick={() => void copy()}>
          {t('recovery.copy')}
        </Button>
        <Button type="button" variant="secondary" onClick={download}>
          {t('recovery.download')}
        </Button>
      </div>
      {notice ? (
        <p role={notice.failed ? 'alert' : 'status'} className="text-sm font-medium">
          {notice.text}
        </p>
      ) : null}
      <div className="flex flex-col gap-1">
        <div className="flex min-h-11 items-start gap-3">
          <input
            id={checkId}
            type="checkbox"
            checked={saved}
            onChange={(event) => {
              setSaved(event.target.checked);
              setMissing(false);
            }}
            aria-describedby={missing ? `${checkId}-error` : undefined}
            aria-invalid={missing ? true : undefined}
            className="mt-2.5 size-6 shrink-0 accent-[var(--color-brand)]"
          />
          <label htmlFor={checkId} className="py-2.5 text-base">
            {t('recovery.saved')}
          </label>
        </div>
        {missing ? (
          <p id={`${checkId}-error`} className="text-sm font-medium text-critical-text">
            {t('recovery.savedRequired')}
          </p>
        ) : null}
      </div>
      <Button
        type="button"
        className="self-start"
        onClick={() => (saved ? onDone() : setMissing(true))}
      >
        {t('recovery.done')}
      </Button>
    </div>
  );
}

function DisableForm({ withPassword, onDone }: { withPassword: boolean; onDone: () => void }) {
  const t = useTranslations('account-2fa');
  const errorText = useErrorText();
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ secret?: string; code?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAlert(null);
    const found = {
      secret: secret.trim()
        ? undefined
        : t(withPassword ? 'validation.password_required' : 'validation.email_required'),
      code: code.trim() ? undefined : t('validation.code_required'),
    };
    setErrors(found);
    if (found.secret || found.code) return;
    setPending(true);
    try {
      await disable(
        withPassword
          ? { password: secret, code: code.trim() }
          : { confirm_email: secret.trim(), code: code.trim() },
      );
      onDone();
    } catch (failure) {
      setAlert(errorText(failure));
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex max-w-md flex-col gap-4"
    >
      <p>{t('disable.intro')}</p>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      {withPassword ? (
        <Input
          type="password"
          label={t('disable.password')}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          error={errors.secret}
          autoComplete="current-password"
        />
      ) : (
        <Input
          type="email"
          label={t('disable.confirmEmail')}
          hint={t('disable.confirmEmailHint')}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          error={errors.secret}
          autoComplete="email"
        />
      )}
      <Input
        label={t('disable.code')}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        error={errors.code}
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Button type="submit" variant="secondary" disabled={pending} className="self-start">
        {pending ? t('disable.submitting') : t('disable.submit')}
      </Button>
    </form>
  );
}

/** `/account/security/2fa`: turn two-step verification (TOTP) on or off. */
export function TwoFactorPage() {
  const t = useTranslations('account-2fa');
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const me = useAccountMe();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [disabledNotice, setDisabledNotice] = useState(false);

  const start = useMutation({
    mutationFn: startSetup,
    onSuccess: (result) => {
      setDisabledNotice(false);
      setSetup(result);
    },
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: accountMeKey });
    await queryClient.invalidateQueries({ queryKey: meQueryKey });
  }

  if (me.isPending) return <Skeleton className="h-40" label={t('page.loading')} />;
  if (me.isError) return <Callout variant="critical" title={t('page.loadError')} />;
  if (!me.data) return null; // anonymous: the account layout sends the visitor to log in
  const enabled = me.data.totp_enabled;

  let body: ReactNode;
  if (codes) {
    body = (
      <Panel title={t('recovery.title')}>
        <RecoveryCodes
          codes={codes}
          onDone={() => {
            setCodes(null);
            void refresh();
          }}
        />
      </Panel>
    );
  } else if (enabled) {
    body = (
      <>
        <Panel title={t('enabled.title')}>
          <p>{t('enabled.intro')}</p>
        </Panel>
        <Panel title={t('disable.title')}>
          <DisableForm
            withPassword={me.data.has_password !== false}
            onDone={() => {
              setDisabledNotice(true);
              void refresh();
            }}
          />
        </Panel>
      </>
    );
  } else if (setup) {
    body = (
      <Panel title={t('page.title')}>
        <SetupFlow
          setup={setup}
          onCancel={() => setSetup(null)}
          onEnabled={(result) => {
            setSetup(null);
            setCodes(result);
          }}
        />
      </Panel>
    );
  } else {
    body = (
      <Panel title={t('page.title')}>
        {start.isError ? <Callout variant="critical" title={errorText(start.error)} /> : null}
        <Button
          type="button"
          className="self-start"
          disabled={start.isPending}
          onClick={() => start.mutate()}
        >
          {start.isPending ? t('setup.starting') : t('setup.start')}
        </Button>
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t('page.title')}</h1>
      <p>
        <Badge tone={enabled ? 'brand' : 'neutral'}>
          {enabled ? t('status.enabled') : t('status.disabled')}
        </Badge>
      </p>
      <p>{t('page.intro')}</p>
      <p className="text-sm text-text-muted">{t('page.socialNote')}</p>
      {disabledNotice && !enabled ? <Callout title={t('disable.done')} /> : null}
      {body}
      <Link
        href="/account/security"
        className="inline-flex min-h-11 items-center self-start underline"
      >
        {t('page.back')}
      </Link>
    </div>
  );
}

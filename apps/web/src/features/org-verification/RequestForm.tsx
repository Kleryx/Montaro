'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { createRequest, myOrgRequestsKey } from './client';
import { orgErrorKey } from './errors';
import { MAX_MESSAGE, ORG_TYPES, type OrgType, SCOPE_FOR } from './schemas';
import { type ScopeChoice, ScopeSearch } from './ScopeSearch';

type Field = 'orgType' | 'orgName' | 'scope' | 'proofUrl' | 'message';

const fieldClass =
  'w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text aria-invalid:border-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/** The request form: type, name, the area or hut it is for, an optional proof and message. */
export function RequestForm({ onSent }: { onSent: () => void }) {
  const t = useTranslations('org-verification');
  const queryClient = useQueryClient();
  const messageId = useId();
  const [orgType, setOrgType] = useState<OrgType | ''>('');
  const [orgName, setOrgName] = useState('');
  const [scope, setScope] = useState<ScopeChoice | null>(null);
  const [proofUrl, setProofUrl] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, true>>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const scopeType = orgType ? SCOPE_FOR[orgType] : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Partial<Record<Field, true>> = {};
    if (!orgType) found.orgType = true;
    if (orgName.trim().length < 2) found.orgName = true;
    if (scopeType && !scope) found.scope = true;
    if (proofUrl.trim() && !isHttpUrl(proofUrl.trim())) found.proofUrl = true;
    if (message.length > MAX_MESSAGE) found.message = true;
    setErrors(found);
    setAlert(null);
    if (Object.keys(found).length > 0 || !orgType) return;
    setPending(true);
    try {
      await createRequest({
        org_type: orgType,
        org_name: orgName.trim(),
        scope_type: scopeType,
        scope_id: scopeType && scope ? scope.id : null,
        proof_url: proofUrl.trim() || null,
        message: message.trim() || null,
      });
      await queryClient.invalidateQueries({ queryKey: myOrgRequestsKey });
      onSent();
    } catch (failure) {
      setAlert(t(`errors.${orgErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  const fieldError = (field: Field) =>
    errors[field] ? t(`account.form.validation.${field}`) : undefined;

  return (
    <section aria-labelledby="org-form-title" className="flex flex-col gap-4">
      <h2 id="org-form-title" className="text-xl font-semibold">
        {t('account.form.title')}
      </h2>
      {alert ? <Callout variant="critical" title={alert} /> : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <fieldset
          className="flex flex-col gap-1"
          aria-describedby={errors.orgType ? `${messageId}-type-error` : undefined}
        >
          <legend className="mb-1 font-semibold">{t('account.form.orgType')}</legend>
          {ORG_TYPES.map((value) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="radio"
                name="org_type"
                value={value}
                checked={orgType === value}
                onChange={() => {
                  if (SCOPE_FOR[value] !== scopeType) setScope(null);
                  setOrgType(value);
                }}
                className="size-5 accent-brand"
              />
              {t(`orgTypes.${value}`)}
            </label>
          ))}
          {errors.orgType ? (
            <p id={`${messageId}-type-error`} role="alert" className="text-sm text-critical-text">
              {t('account.form.validation.orgType')}
            </p>
          ) : null}
        </fieldset>
        <Input
          label={t('account.form.orgName')}
          hint={t('account.form.orgNameHint')}
          value={orgName}
          maxLength={200}
          onChange={(event) => setOrgName(event.target.value)}
          error={fieldError('orgName')}
          autoComplete="organization"
        />
        {scopeType ? (
          <ScopeSearch
            key={scopeType}
            type={scopeType}
            value={scope}
            onChange={setScope}
            error={fieldError('scope')}
          />
        ) : null}
        <Input
          type="url"
          label={t('account.form.proofUrl')}
          hint={t('account.form.proofUrlHint')}
          value={proofUrl}
          maxLength={500}
          onChange={(event) => setProofUrl(event.target.value)}
          error={fieldError('proofUrl')}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={messageId} className="font-semibold">
            {t('account.form.message')}
          </label>
          <p id={`${messageId}-hint`} className="text-sm text-text-muted">
            {t('account.form.messageHint', { max: MAX_MESSAGE })}
          </p>
          <textarea
            id={messageId}
            rows={4}
            maxLength={MAX_MESSAGE}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            aria-invalid={errors.message ? true : undefined}
            aria-describedby={`${messageId}-hint${errors.message ? ` ${messageId}-error` : ''}`}
            className={fieldClass}
          />
          {errors.message ? (
            <p id={`${messageId}-error`} role="alert" className="text-sm text-critical-text">
              {t('account.form.validation.message')}
            </p>
          ) : null}
        </div>
        <Button type="submit" className="self-start" disabled={pending}>
          {pending ? t('account.form.submitting') : t('account.form.submit')}
        </Button>
      </form>
    </section>
  );
}

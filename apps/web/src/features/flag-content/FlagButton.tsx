'use client';

import { Button, Callout, Dialog } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

import { FLAG_REASONS, FLAG_TEXT_MAX, type FlagReason, type FlagTarget, sendFlag } from './client';

function FlagIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
    </svg>
  );
}

function FlagForm({ target, onDone }: { target: FlagTarget; onDone: () => void }) {
  const t = useTranslations('admin-moderation');
  const router = useRouter();
  const pathname = usePathname();
  const [reason, setReason] = useState<FlagReason | null>(null);
  const [text, setText] = useState('');
  const [missingReason, setMissingReason] = useState(false);
  const textId = useId();
  const hintId = `${textId}-hint`;

  const send = useMutation({
    mutationFn: (chosen: FlagReason) => sendFlag(target, chosen, text),
  });

  function goToLogin() {
    const here = `${pathname}${window.location.search}`;
    router.push(`/login?next=${encodeURIComponent(here)}`);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason) {
      setMissingReason(true);
      return;
    }
    setMissingReason(false);
    send.mutate(reason, {
      onError: (error) => {
        if (error instanceof ApiError && error.status === 401) goToLogin();
      },
    });
  }

  if (send.isSuccess) {
    return (
      <div className="space-y-4">
        <p role="status" className="text-lg font-medium">
          {t('flag.thanks')}
        </p>
        <Button onClick={onDone}>{t('flag.close')}</Button>
      </div>
    );
  }

  const alreadyFlagged = send.error instanceof ApiError && send.error.status === 409;
  let failure: string | null = null;
  if (alreadyFlagged) failure = t('flag.alreadyFlagged');
  else if (send.error instanceof ApiError && send.error.status === 401)
    failure = t('flag.loginRequired');
  else if (send.isError) failure = t('flag.failed');

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <fieldset className="space-y-1">
        <legend className="mb-1 font-medium">{t('flag.reasonLegend')}</legend>
        {FLAG_REASONS.map((value) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="radio"
              name="flag-reason"
              value={value}
              checked={reason === value}
              onChange={() => {
                setReason(value);
                setMissingReason(false);
              }}
              aria-describedby={missingReason ? `${textId}-reason-error` : undefined}
              className="size-5"
            />
            {t(`flag.reasons.${value}`)}
          </label>
        ))}
        {missingReason ? (
          <p
            id={`${textId}-reason-error`}
            role="alert"
            className="font-semibold text-critical-text"
          >
            {t('flag.reasonRequired')}
          </p>
        ) : null}
      </fieldset>
      <div className="space-y-1">
        <label htmlFor={textId} className="block font-medium">
          {t('flag.textLabel')}
        </label>
        <p id={hintId} className="text-sm text-text-muted">
          {t('flag.textHint', { max: FLAG_TEXT_MAX })}
        </p>
        <textarea
          id={textId}
          rows={3}
          maxLength={FLAG_TEXT_MAX}
          value={text}
          aria-describedby={hintId}
          onChange={(event) => setText(event.target.value)}
          className="w-full rounded-md border border-border-strong bg-surface p-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
      </div>
      <div role="alert">
        {failure ? (
          <Callout variant={alreadyFlagged ? 'info' : 'critical'} title={failure} />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={send.isPending}>
          {send.isPending ? t('flag.sending') : t('flag.submit')}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('flag.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** "Report" on community content: asks for a reason, handles anonymous visitors and repeats. */
export function FlagButton({ target }: { target: FlagTarget }) {
  const t = useTranslations('admin-moderation');
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useSession();
  const [open, setOpen] = useState(false);

  function onClick() {
    if (status === 'anonymous') {
      const here = `${pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        aria-label={t('flag.buttonLabel')}
        disabled={status === 'loading'}
        onClick={onClick}
      >
        <FlagIcon />
        {t('flag.button')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('flag.title')}
        description={t('flag.description')}
        closeLabel={t('flag.close')}
      >
        {open ? <FlagForm target={target} onDone={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
}

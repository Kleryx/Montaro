'use client';

import { Button, Callout, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { verificationKey } from '@/features/trail-verification/api';

import {
  currentKey,
  deleteVerification,
  getVerification,
  listKey,
  putVerification,
} from './client';
import { errorKey } from './display';
import { METHODS, type AdminVerification } from './schemas';
import { checkDraft, type Draft, NOTE_MAX, today, type ValidationError } from './validation';

const fieldClass =
  'w-full rounded-md border border-border-strong bg-surface px-3 text-base text-text aria-invalid:border-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function initialDraft(current: AdminVerification | null | undefined): Draft {
  return {
    method: current?.method ?? 'field',
    sourceUrl: current?.source_url ?? '',
    note: current?.note ?? '',
    verifiedAt: current?.verified_at ?? today(),
  };
}

type Errors = Partial<Record<'source' | 'note' | 'date', ValidationError>>;

type Done = 'saved' | 'deleted' | null;

function Form({
  slug,
  name,
  current,
  done,
  setDone,
}: {
  slug: string;
  name: string;
  current: AdminVerification | null;
  done: Done;
  setDone: (done: Done) => void;
}) {
  const t = useTranslations('trail-verification');
  const queryClient = useQueryClient();
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(current));
  const [errors, setErrors] = useState<Errors>({});

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: currentKey(slug) }),
      queryClient.invalidateQueries({ queryKey: listKey }),
      queryClient.invalidateQueries({ queryKey: verificationKey(slug) }),
    ]);
  };
  const save = useMutation({
    mutationFn: (input: Parameters<typeof putVerification>[1]) => putVerification(slug, input),
    onSuccess: async () => {
      setDone('saved');
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteVerification(slug),
    onSuccess: async () => {
      setDone('deleted');
      await refresh();
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setDone(null);
    remove.reset();
    const checked = checkDraft(draft);
    if ('errors' in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    save.mutate(checked.input);
  };

  const message = (key: ValidationError | undefined) =>
    key ? t(`admin.validation.${key}`, { max: NOTE_MAX }) : undefined;
  const failed = save.error ?? remove.error;
  const noteId = `${id}-note`;
  const noteError = message(errors.note);

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={onSubmit}
      noValidate
      aria-label={t('admin.form.title', { name })}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-method`} className="font-semibold">
          {t('admin.form.method')}
        </label>
        <select
          id={`${id}-method`}
          value={draft.method}
          onChange={(event) =>
            setDraft({ ...draft, method: event.target.value as Draft['method'] })
          }
          className={`${fieldClass} h-11`}
        >
          {METHODS.map((method) => (
            <option key={method} value={method}>
              {method === 'field' ? t('admin.form.methodField') : t('admin.form.methodOfficial')}
            </option>
          ))}
        </select>
      </div>
      <Input
        label={t('admin.form.sourceUrl')}
        type="url"
        inputMode="url"
        hint={t('admin.form.sourceUrlHint')}
        value={draft.sourceUrl}
        onChange={(event) => setDraft({ ...draft, sourceUrl: event.target.value })}
        error={message(errors.source)}
      />
      <Input
        label={t('admin.form.verifiedAt')}
        type="date"
        max={today()}
        hint={t('admin.form.verifiedAtHint')}
        value={draft.verifiedAt}
        onChange={(event) => setDraft({ ...draft, verifiedAt: event.target.value })}
        error={message(errors.date)}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={noteId} className="font-semibold">
          {t('admin.form.note')}
        </label>
        <textarea
          id={noteId}
          rows={3}
          value={draft.note}
          onChange={(event) => setDraft({ ...draft, note: event.target.value })}
          aria-invalid={noteError ? true : undefined}
          aria-describedby={`${noteId}-hint${noteError ? ` ${noteId}-error` : ''}`}
          className={`${fieldClass} py-2`}
        />
        <p id={`${noteId}-hint`} className="text-sm text-text-muted">
          {t('admin.form.noteHint', { count: draft.note.trim().length, max: NOTE_MAX })}
        </p>
        {noteError ? (
          <p id={`${noteId}-error`} className="text-sm font-semibold text-critical-text">
            {noteError}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? t('admin.form.saving') : t('admin.form.save')}
        </Button>
        {current ? (
          <Button
            type="button"
            variant="danger"
            disabled={remove.isPending}
            onClick={() => {
              setDone(null);
              save.reset();
              remove.mutate();
            }}
          >
            {remove.isPending ? t('admin.form.deleting') : t('admin.form.delete')}
          </Button>
        ) : null}
      </div>
      <div aria-live="polite">
        {failed ? (
          <p role="alert" className="font-semibold text-critical-text">
            {t(`admin.errors.${errorKey(failed)}`)}
          </p>
        ) : null}
        {done ? <p role="status">{t(`admin.form.${done}`)}</p> : null}
      </div>
    </form>
  );
}

/** The verification of one trail: what exists today and the form to set or delete it. */
export function VerificationForm({ slug, name }: { slug: string; name: string }) {
  const t = useTranslations('trail-verification');
  // Kept here: the form below remounts when the stored verification changes.
  const [done, setDone] = useState<Done>(null);
  const current = useQuery({
    queryKey: currentKey(slug),
    queryFn: ({ signal }) => getVerification(slug, signal),
  });

  if (current.isPending) return <Skeleton className="h-40" label={t('admin.loading')} />;
  if (current.isError) {
    return (
      <Callout variant="critical" title={t('admin.form.loadFailed')}>
        <p>{t(`admin.errors.${errorKey(current.error)}`)}</p>
        <Button variant="secondary" onClick={() => void current.refetch()}>
          {t('admin.retry')}
        </Button>
      </Callout>
    );
  }
  const value = current.data;
  return (
    <section aria-labelledby={`verification-${slug}`}>
      <h2 id={`verification-${slug}`} className="text-xl font-semibold">
        {t('admin.form.title', { name })}
      </h2>
      {value ? null : <p className="mt-1 text-text-muted">{t('admin.form.none')}</p>}
      <Form
        // Remount when the stored verification changes so the form starts from it.
        key={`${value?.method}:${value?.verified_at}:${value?.source_url}:${value?.note}`}
        slug={slug}
        name={name}
        current={value}
        done={done}
        setDone={setDone}
      />
    </section>
  );
}

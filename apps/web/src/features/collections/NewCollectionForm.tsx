'use client';

import { Button, Input, SegmentedControl } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import type { Visibility } from './api';

const NAME_MAX = 80;

/** Name and visibility of a new collection; `onSubmit` does the saving. */
export function NewCollectionForm({
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onSubmit: (values: { name: string; visibility: Visibility }) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('collections');
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [nameError, setNameError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setNameError(t('new.nameError', { max: NAME_MAX }));
      return;
    }
    setNameError(null);
    onSubmit({ name: trimmed, visibility });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Input
        label={t('new.name')}
        value={name}
        maxLength={NAME_MAX}
        required
        error={nameError ?? undefined}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="flex flex-col gap-2">
        <SegmentedControl
          label={t('new.visibility')}
          value={visibility}
          onValueChange={(value) => setVisibility(value as Visibility)}
          options={[
            { value: 'private', label: t('visibility.private') },
            { value: 'link', label: t('visibility.link') },
            { value: 'public', label: t('visibility.public') },
          ]}
        />
        <p className="text-sm text-text-muted">{t(`visibility.${visibility}Explanation`)}</p>
      </div>
      {error ? (
        <p role="alert" className="font-medium text-critical-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('new.cancel')}
        </Button>
        <Button type="submit" disabled={busy}>
          {t('new.submit')}
        </Button>
      </div>
    </form>
  );
}

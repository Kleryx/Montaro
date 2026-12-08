'use client';

import { Button, Callout, Input, SegmentedControl } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { ApiError } from '@/lib/api';

import { type HutState, type HutStatus, hutStatusKey, type HutWater, saveHutStatus } from './api';

const NOTE_MAX = 500;

/** Update form for the keeper of the hut (or an admin). */
export function HutStatusForm({ placeId, current }: { placeId: string; current: HutStatus }) {
  const t = useTranslations('hut-status');
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<HutState>(current.status);
  const [water, setWater] = useState<HutWater>(current.water);
  const [noteRo, setNoteRo] = useState(current.note_ro ?? '');
  const [noteEn, setNoteEn] = useState(current.note_en ?? '');

  const save = useMutation({
    mutationFn: () =>
      saveHutStatus(placeId, {
        status,
        water,
        note_ro: noteRo.trim() || null,
        note_en: noteEn.trim() || null,
      }),
    onSuccess: (data) => queryClient.setQueryData(hutStatusKey(placeId), data),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  const forbidden = save.error instanceof ApiError && save.error.status === 403;
  return (
    <form
      onSubmit={submit}
      aria-labelledby="hut-status-form-title"
      className="flex flex-col gap-3 rounded-md border border-border p-3"
    >
      <h3 id="hut-status-form-title" className="font-semibold">
        {t('form.title')}
      </h3>
      <SegmentedControl
        label={t('statusLabel')}
        value={status}
        onValueChange={(value) => setStatus(value as HutState)}
        options={(['open', 'closed', 'unknown'] as const).map((v) => ({
          value: v,
          label: t(`status.${v}`),
        }))}
      />
      <SegmentedControl
        label={t('waterLabel')}
        value={water}
        onValueChange={(value) => setWater(value as HutWater)}
        options={(['available', 'unavailable', 'unknown'] as const).map((v) => ({
          value: v,
          label: t(`water.${v}`),
        }))}
      />
      <Input
        label={t('form.noteRo')}
        value={noteRo}
        maxLength={NOTE_MAX}
        onChange={(e) => setNoteRo(e.target.value)}
      />
      <Input
        label={t('form.noteEn')}
        value={noteEn}
        maxLength={NOTE_MAX}
        onChange={(e) => setNoteEn(e.target.value)}
      />
      {save.isError ? (
        <Callout variant="warning" title={forbidden ? t('errors.forbidden') : t('errors.save')} />
      ) : null}
      {save.isSuccess ? <p role="status">{t('form.saved')}</p> : null}
      <Button type="submit" className="self-start" disabled={save.isPending}>
        {save.isPending ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  );
}

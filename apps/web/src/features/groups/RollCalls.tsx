'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { groupKey, takeRollCall } from './client';
import type { Checkpoint, Group, RollCall } from './schemas';

type Mark = 'present' | 'absent' | 'none';

/** Organizer only: mark who is present or absent at a checkpoint. */
export function RollCallForm({
  group,
  onTaken,
}: {
  group: Group;
  onTaken: (call: RollCall) => void;
}) {
  const t = useTranslations('groups');
  const queryClient = useQueryClient();
  const checkpoints = [...group.checkpoints].sort((a, b) => a.order - b.order);
  const [checkpointId, setCheckpointId] = useState('');
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const send = useMutation({
    mutationFn: (call: RollCall) =>
      takeRollCall(group.id, {
        checkpoint_id: call.checkpoint_id,
        taken_at: call.taken_at,
        present_user_ids: call.present_user_ids,
        absent_user_ids: call.absent_user_ids,
      }),
    onSuccess: async (_data, call) => {
      onTaken(call);
      setMarks({});
      setDone(true);
      await queryClient.invalidateQueries({ queryKey: groupKey(group.id) });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    const present = group.members.filter((m) => marks[m.user_id] === 'present');
    const absent = group.members.filter((m) => marks[m.user_id] === 'absent');
    if (!checkpointId) return setProblem(t('validation.checkpoint_required'));
    if (present.length + absent.length === 0) return setProblem(t('validation.marks_required'));
    setProblem(null);
    send.mutate({
      checkpoint_id: checkpointId,
      taken_at: new Date().toISOString(),
      present_user_ids: present.map((m) => m.user_id),
      absent_user_ids: absent.map((m) => m.user_id),
    });
  }

  if (checkpoints.length === 0) {
    return <p>{t('rollCalls.needCheckpoints')}</p>;
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">{t('rollCalls.new')}</h3>
      {send.isError ? <Callout variant="critical" title={t('errors.rollCallFailed')} /> : null}
      {problem ? <p role="alert">{problem}</p> : null}
      {done ? <p role="status">{t('rollCalls.saved')}</p> : null}
      <div className="flex flex-col gap-1">
        <label htmlFor="roll-checkpoint" className="font-medium">
          {t('rollCalls.checkpoint')}
        </label>
        <select
          id="roll-checkpoint"
          value={checkpointId}
          onChange={(e) => setCheckpointId(e.target.value)}
          className="h-11 rounded-md border border-border-strong bg-surface px-3"
        >
          <option value="">{t('rollCalls.choose')}</option>
          {checkpoints.map((point) => (
            <option key={point.id} value={point.id}>
              {point.name}
            </option>
          ))}
        </select>
      </div>
      {group.members.map((member) => (
        <fieldset key={member.user_id} className="flex flex-wrap items-center gap-3">
          <legend className="font-medium">{member.display_name}</legend>
          {(['present', 'absent', 'none'] as const).map((mark) => (
            <label key={mark} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name={`mark-${member.user_id}`}
                checked={(marks[member.user_id] ?? 'none') === mark}
                onChange={() => setMarks((current) => ({ ...current, [member.user_id]: mark }))}
              />
              {t(`rollCalls.mark.${mark}`)}
            </label>
          ))}
        </fieldset>
      ))}
      <div>
        <Button type="submit" disabled={send.isPending}>
          {send.isPending ? t('rollCalls.saving') : t('rollCalls.save')}
        </Button>
      </div>
    </form>
  );
}

/** The roll calls taken so far, newest first. */
export function RollCallHistory({
  calls,
  checkpoints,
  names,
}: {
  calls: readonly RollCall[];
  checkpoints: readonly Checkpoint[];
  names: ReadonlyMap<string, string>;
}) {
  const t = useTranslations('groups');
  const format = useFormatter();
  const sorted = [...calls].sort((a, b) => b.taken_at.localeCompare(a.taken_at));
  const list = (ids: readonly string[]) =>
    ids.length === 0
      ? t('rollCalls.nobody')
      : ids.map((id) => names.get(id) ?? t('rollCalls.unknownMember')).join(', ');

  return (
    <section aria-labelledby="group-rollcalls" className="flex flex-col gap-3">
      <h2 id="group-rollcalls" className="text-xl font-semibold">
        {t('rollCalls.title')}
      </h2>
      {sorted.length === 0 ? <p>{t('rollCalls.empty')}</p> : null}
      <ul className="flex flex-col gap-2">
        {sorted.map((call, index) => (
          <li
            key={call.id ?? `${call.taken_at}-${index}`}
            className="rounded-md border border-border-strong bg-surface p-3"
          >
            <p className="font-medium">
              {checkpoints.find((point) => point.id === call.checkpoint_id)?.name ??
                t('rollCalls.unknownCheckpoint')}
              {' · '}
              {format.dateTime(new Date(call.taken_at), {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
            <p>{t('rollCalls.present', { names: list(call.present_user_ids) })}</p>
            <p>{t('rollCalls.absent', { names: list(call.absent_user_ids) })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

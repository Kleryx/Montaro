'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { groupKey, saveCheckpoints } from './client';
import { type CheckpointRow, parseCoordinate, validateCheckpoints } from './form';
import { type Checkpoint, MAX_CHECKPOINTS } from './schemas';

function fromGroup(checkpoints: readonly Checkpoint[]): CheckpointRow[] {
  return [...checkpoints]
    .sort((a, b) => a.order - b.order)
    .map((point) => ({
      key: point.id,
      name: point.name,
      lon: String(point.lon),
      lat: String(point.lat),
    }));
}

/** Organizer only: the ordered checkpoints of the tour (at most 20). */
export function CheckpointEditor({
  groupId,
  checkpoints,
}: {
  groupId: string;
  checkpoints: readonly Checkpoint[];
}) {
  const t = useTranslations('groups');
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<CheckpointRow[]>(() => fromGroup(checkpoints));
  const [showErrors, setShowErrors] = useState(false);
  const [saved, setSaved] = useState(false);
  const counter = useRef(0);
  const check = validateCheckpoints(rows);

  const save = useMutation({
    mutationFn: () =>
      saveCheckpoints(
        groupId,
        rows.map((row) => ({
          name: row.name.trim(),
          lon: parseCoordinate(row.lon, 180) ?? 0,
          lat: parseCoordinate(row.lat, 90) ?? 0,
        })),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: groupKey(groupId) });
      setSaved(true);
    },
  });

  const change = (next: CheckpointRow[]) => {
    setSaved(false);
    setRows(next);
  };
  const update = (key: string, field: 'name' | 'lon' | 'lat', value: string) =>
    change(rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    const current = rows[index];
    const other = rows[target];
    if (!current || !other) return;
    const next = [...rows];
    next[index] = other;
    next[target] = current;
    change(next);
  };
  const message = (key?: string) => (key ? t(`validation.${key}`) : undefined);

  return (
    <section aria-labelledby="group-checkpoints" className="flex flex-col gap-3">
      <h2 id="group-checkpoints" className="text-xl font-semibold">
        {t('checkpoints.editorTitle')}
      </h2>
      <p className="text-sm text-text-muted">{t('checkpoints.hint', { max: MAX_CHECKPOINTS })}</p>
      {save.isError ? <Callout variant="critical" title={t('errors.checkpointsFailed')} /> : null}
      {saved ? <p role="status">{t('checkpoints.saved')}</p> : null}
      {rows.length === 0 ? <p>{t('checkpoints.empty')}</p> : null}
      <ol className="flex flex-col gap-3">
        {rows.map((row, index) => {
          const errors = showErrors ? (check.rows[row.key] ?? {}) : {};
          return (
            <li
              key={row.key}
              aria-label={t('checkpoints.rowLabel', { n: index + 1 })}
              className="flex flex-col gap-2 rounded-md border border-border-strong bg-surface p-3"
            >
              <Input
                label={t('checkpoints.name', { n: index + 1 })}
                value={row.name}
                onChange={(e) => update(row.key, 'name', e.target.value)}
                error={message(errors.name)}
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  label={t('checkpoints.lon', { n: index + 1 })}
                  inputMode="decimal"
                  value={row.lon}
                  onChange={(e) => update(row.key, 'lon', e.target.value)}
                  error={message(errors.lon)}
                />
                <Input
                  label={t('checkpoints.lat', { n: index + 1 })}
                  inputMode="decimal"
                  value={row.lat}
                  onChange={(e) => update(row.key, 'lat', e.target.value)}
                  error={message(errors.lat)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={index === 0} onClick={() => move(index, -1)}>
                  {t('checkpoints.up', { n: index + 1 })}
                </Button>
                <Button
                  variant="secondary"
                  disabled={index === rows.length - 1}
                  onClick={() => move(index, 1)}
                >
                  {t('checkpoints.down', { n: index + 1 })}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => change(rows.filter((item) => item.key !== row.key))}
                >
                  {t('checkpoints.remove', { n: index + 1 })}
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      {showErrors && check.tooMany ? <p role="alert">{t('validation.too_many')}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={rows.length >= MAX_CHECKPOINTS}
          onClick={() => {
            counter.current += 1;
            change([...rows, { key: `new-${counter.current}`, name: '', lon: '', lat: '' }]);
          }}
        >
          {t('checkpoints.add')}
        </Button>
        <Button
          disabled={save.isPending}
          onClick={() => {
            setShowErrors(true);
            if (check.valid) save.mutate();
          }}
        >
          {save.isPending ? t('checkpoints.saving') : t('checkpoints.save')}
        </Button>
      </div>
    </section>
  );
}

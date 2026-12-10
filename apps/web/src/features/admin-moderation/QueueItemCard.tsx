'use client';

import { Badge, Button, Callout, Dialog } from '@montaro/ui';
import { useTranslations, useFormatter } from 'next-intl';
import { useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import type { Decision } from './client';
import { BAN_DAYS, type BanDays, type DecisionAction, NOTE_MAX, type QueueItem } from './schemas';

interface Props {
  item: QueueItem;
  pending: boolean;
  error: Error | null;
  onDecide: (decision: Decision) => void;
}

/** One reported item: preview, reasons and the three decisions, with confirmation when it is final. */
export function QueueItemCard({ item, pending, error, onDecide }: Props) {
  const t = useTranslations('admin-moderation');
  const format = useFormatter();
  const [note, setNote] = useState('');
  const [ban, setBan] = useState<BanDays>(0);
  const [confirming, setConfirming] = useState<DecisionAction | null>(null);
  const noteId = useId();
  const noteHintId = `${noteId}-hint`;
  const banId = useId();
  const banHintId = `${banId}-hint`;
  const headingId = useId();

  const typeLabel = t.has(`types.${item.target.type}`)
    ? t(`types.${item.target.type}`)
    : item.target.type;
  const open = item.status === 'open';

  function choose(action: DecisionAction) {
    const suspends = action !== 'approve' && ban > 0;
    if (action === 'delete' || suspends) {
      setConfirming(action);
      return;
    }
    send(action);
  }

  function send(action: DecisionAction) {
    setConfirming(null);
    onDecide({ action, note, banUserDays: action === 'approve' ? null : ban });
  }

  let failure: string | null = null;
  if (error instanceof ApiError && error.status === 404) failure = t('decision.notFound');
  else if (error) failure = t('decision.failed');

  const days = confirming && confirming !== 'approve' ? ban : 0;

  return (
    <li className="rounded-md border border-border p-4" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={headingId} className="text-lg font-semibold">
          {typeLabel}
        </h2>
        <Badge tone="neutral">{t('item.flags', { count: item.flags_count })}</Badge>
        {item.auto_hidden ? <Badge tone="critical">{t('item.autoHidden')}</Badge> : null}
        {!open ? <Badge tone="brand">{t('item.resolved')}</Badge> : null}
      </div>
      <p className="mt-1 text-sm text-text-muted">
        {t('item.createdAt', {
          date: format.dateTime(new Date(item.created_at), {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        })}
        {item.preview.author
          ? ` · ${t('item.author', { name: item.preview.author.display_name })}`
          : ''}
      </p>
      <p className="mt-2 text-sm">
        <span className="font-medium">{t('item.reasonsLabel')}: </span>
        {item.reasons
          .map((reason) => (t.has(`reasons.${reason}`) ? t(`reasons.${reason}`) : reason))
          .join(', ')}
      </p>
      <Callout className="mt-3">
        <blockquote>
          {item.preview.text ? (
            <p className="whitespace-pre-line break-words">{item.preview.text}</p>
          ) : (
            <p className="text-text-muted">{t('item.textUnknown')}</p>
          )}
          {item.preview.image_url ? (
            <img
              src={item.preview.image_url}
              alt={t('item.imageAlt')}
              loading="lazy"
              className="mt-2 max-h-48 rounded-md"
            />
          ) : null}
        </blockquote>
      </Callout>

      {open ? (
        <fieldset className="mt-4 space-y-3" disabled={pending}>
          <legend className="sr-only">{t('decision.legend', { type: typeLabel })}</legend>
          <div className="space-y-1">
            <label htmlFor={noteId} className="block font-medium">
              {t('decision.note')}
            </label>
            <p id={noteHintId} className="text-sm text-text-muted">
              {t('decision.noteHint', { max: NOTE_MAX })}
            </p>
            <textarea
              id={noteId}
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              aria-describedby={noteHintId}
              onChange={(event) => setNote(event.target.value)}
              className="w-full rounded-md border border-border-strong bg-surface p-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={banId} className="block font-medium">
              {t('decision.ban')}
            </label>
            <p id={banHintId} className="text-sm text-text-muted">
              {t('decision.banHint')}
            </p>
            <select
              id={banId}
              value={ban}
              aria-describedby={banHintId}
              onChange={(event) => setBan(Number(event.target.value) as BanDays)}
              className="h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {BAN_DAYS.map((value) => (
                <option key={value} value={value}>
                  {t(`decision.banOptions.${value}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => choose('approve')}>
              {t('decision.approve')}
              <span className="sr-only"> ({typeLabel})</span>
            </Button>
            <Button type="button" variant="secondary" onClick={() => choose('hide')}>
              {t('decision.hide')}
              <span className="sr-only"> ({typeLabel})</span>
            </Button>
            <Button type="button" variant="danger" onClick={() => choose('delete')}>
              {t('decision.delete')}
              <span className="sr-only"> ({typeLabel})</span>
            </Button>
          </div>
          {pending ? <p role="status">{t('decision.working')}</p> : null}
          {failure ? (
            <p role="alert" className="font-semibold text-critical-text">
              {failure}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <Dialog
        open={confirming !== null}
        onOpenChange={(value) => {
          if (!value) setConfirming(null);
        }}
        title={t('decision.confirmTitle')}
        closeLabel={t('decision.close')}
      >
        {confirming ? (
          <div className="space-y-3">
            <p className="font-medium">
              {t(`decision.${confirming}`)} · {typeLabel}
            </p>
            {confirming === 'delete' ? <p>{t('decision.confirmDelete')}</p> : null}
            {days > 0 ? <p>{t('decision.confirmBan', { days })}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={confirming === 'delete' ? 'danger' : 'primary'}
                onClick={() => send(confirming)}
              >
                {t('decision.confirm')}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setConfirming(null)}>
                {t('decision.cancel')}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </li>
  );
}

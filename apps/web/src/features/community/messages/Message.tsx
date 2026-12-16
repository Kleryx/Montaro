'use client';

import { Button, Dialog, NoteIcon, RouteIcon } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';

import {
  ANSWERS,
  answerMessage,
  type Attachment,
  type ChatMessage,
  deleteMessage,
  messagesKey,
  REPORT_REASONS,
  type ReportReason,
  reportMessage,
} from './api';
import { ChatAvatar } from './ChatAvatar';

const SMALL = 'h-9 min-h-9 px-2.5 text-sm pointer-coarse:h-11 pointer-coarse:min-h-11';

function AttachmentCard({ attachment }: { attachment: Attachment }) {
  const t = useTranslations('community-messages');
  const kind = t(`attachment.${attachment.kind}`);
  if (!attachment.available) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-surface-muted p-2.5 text-sm text-text-muted">
        {t('attachment.unavailable', { kind })}
      </p>
    );
  }
  if (attachment.kind === 'photo') {
    return attachment.thumb_url ? (
      // eslint-disable-next-line @next/next/no-img-element -- a small thumbnail from the media bucket
      <img src={attachment.thumb_url} alt={kind} loading="lazy" className="max-h-48 rounded-xl object-cover" />
    ) : null;
  }
  const href =
    attachment.kind === 'trail' ? `/trails/${attachment.slug ?? ''}` : `/plan?plan=${attachment.id}`;
  const body = (
    <>
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-brand"
      >
        {attachment.kind === 'trail' ? <RouteIcon size={20} /> : <NoteIcon size={20} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs uppercase tracking-wide text-text-muted">{kind}</span>
        <span className="block truncate font-semibold text-text">{attachment.name ?? t('unknown')}</span>
      </span>
    </>
  );
  const linkable = attachment.kind === 'plan' || attachment.slug;
  return linkable ? (
    <Link
      href={href}
      className="mt-ease flex min-h-11 items-center gap-3 rounded-xl border border-border bg-surface p-2 shadow-card hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {body}
    </Link>
  ) : (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-2">{body}</div>
  );
}

function JoinAnswers({ message }: { message: ChatMessage }) {
  const t = useTranslations('community-messages');
  const client = useQueryClient();
  const answer = useMutation({
    mutationFn: (value: (typeof ANSWERS)[number]) =>
      answerMessage(message.conversation_id, message.id, value),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: messagesKey(message.conversation_id) }),
  });
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-xl bg-surface p-3 text-text">
      <p className="font-semibold">{t('join.question')}</p>
      {message.mine ? null : (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('join.question')}>
          {ANSWERS.map((value) => (
            <Button
              key={value}
              type="button"
              size="md"
              variant={message.my_answer === value ? 'primary' : 'secondary'}
              aria-pressed={message.my_answer === value}
              disabled={answer.isPending}
              onClick={() => answer.mutate(value)}
            >
              {t(`join.answers.${value}`)}
            </Button>
          ))}
        </div>
      )}
      {answer.isError ? (
        <p role="alert" className="font-semibold text-critical-text">
          {t('join.failed')}
        </p>
      ) : null}
      {message.responses.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5 text-sm">
          {message.responses.map((r) => (
            <li key={r.user.id} className="rounded-full bg-surface-muted px-2.5 py-0.5">
              {r.user.display_name || t('unknown')}: {t(`join.answers.${r.answer}`)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">{t('join.noAnswers')}</p>
      )}
    </div>
  );
}

function ReportDialog({
  message,
  open,
  onOpenChange,
}: {
  message: ChatMessage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('community-messages');
  const [reason, setReason] = useState<ReportReason>('other');
  const report = useMutation({
    mutationFn: () => reportMessage(message.conversation_id, message.id, reason),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('report.title')}
      description={t('report.description')}
      closeLabel={t('close')}
    >
      {report.isSuccess ? (
        <p role="status" className="font-semibold">
          {t('report.done')}
        </p>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            report.mutate();
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 font-semibold">{t('report.reason')}</legend>
            {REPORT_REASONS.map((value) => (
              <label
                key={value}
                className="mt-ease flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-surface-muted"
              >
                <input
                  type="radio"
                  name="reason"
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                />
                {t(`report.reasons.${value}`)}
              </label>
            ))}
          </fieldset>
          {report.isError ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t('report.failed')}
            </p>
          ) : null}
          <Button type="submit" disabled={report.isPending}>
            {t('report.send')}
          </Button>
        </form>
      )}
    </Dialog>
  );
}

/** One message: text, attachment, the "vin cu mine?" answers; delete for the author, report for others. */
export function MessageItem({
  message,
  showAuthor,
  startsGroup = true,
}: {
  message: ChatMessage;
  showAuthor: boolean;
  /** The first message of a run from the same sender: gets the name, the avatar and more space. */
  startsGroup?: boolean;
}) {
  const t = useTranslations('community-messages');
  const format = useFormatter();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [reporting, setReporting] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteMessage(message.conversation_id, message.id),
    onSuccess: () => client.invalidateQueries({ queryKey: messagesKey(message.conversation_id) }),
  });
  return (
    <li
      className={`community-rise flex items-end gap-2 ${message.mine ? 'flex-row-reverse' : ''} ${
        startsGroup ? 'mt-2' : '-mt-1.5'
      }`}
    >
      {message.mine ? null : (
        <span className="w-8 shrink-0 self-start">
          {startsGroup ? <ChatAvatar author={message.author} size={32} /> : null}
        </span>
      )}
      <div className={`flex min-w-0 max-w-[85%] flex-col ${message.mine ? 'items-end' : 'items-start'}`}>
      <div
        className={`rounded-2xl px-3.5 py-2.5 shadow-card ${
          message.mine
            ? `bg-brand text-on-brand ${startsGroup ? 'rounded-tr-md' : ''}`
            : `bg-surface-muted text-text ${startsGroup ? 'rounded-tl-md' : ''}`
        }`}
      >
        {showAuthor && !message.mine && startsGroup ? (
          <p className="text-sm font-semibold">{message.author.display_name || t('unknown')}</p>
        ) : null}
        {message.text ? <p className="whitespace-pre-line break-words">{message.text}</p> : null}
        {message.attachment ? (
          <div className="mt-2">
            <AttachmentCard attachment={message.attachment} />
          </div>
        ) : null}
        {message.kind === 'join' ? <JoinAnswers message={message} /> : null}
        <p className={`mt-1 text-xs ${message.mine ? 'text-on-brand/80' : 'text-text-muted'}`}>
          <time dateTime={message.created_at}>
            {format.dateTime(new Date(message.created_at), { timeStyle: 'short' })}
          </time>
        </p>
      </div>
      <div className="mt-1 flex items-center gap-2 text-sm">
        {message.mine ? (
          confirming ? (
            <>
              <span>{t('delete.confirm')}</span>
              <Button
                type="button"
                variant="secondary"
                className={SMALL}
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                {t('delete.yes')}
              </Button>
              <Button type="button" variant="ghost" className={SMALL} onClick={() => setConfirming(false)}>
                {t('delete.no')}
              </Button>
            </>
          ) : (
            <Button type="button" variant="ghost" className={SMALL} onClick={() => setConfirming(true)}>
              {t('delete.action')}
            </Button>
          )
        ) : (
          <Button type="button" variant="ghost" className={SMALL} onClick={() => setReporting(true)}>
            {t('report.action')}
          </Button>
        )}
        {remove.isError ? (
          <span role="alert" className="font-semibold text-critical-text">
            {t('delete.failed')}
          </span>
        ) : null}
      </div>
      </div>
      {message.mine ? null : (
        <ReportDialog message={message} open={reporting} onOpenChange={setReporting} />
      )}
    </li>
  );
}

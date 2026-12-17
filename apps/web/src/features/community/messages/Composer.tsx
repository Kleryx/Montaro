'use client';

import { Callout, CameraIcon, Input, NoteIcon, RouteIcon } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  type Attachment,
  conversationsKey,
  getMyId,
  listMyPhotos,
  listMyPlans,
  MAX_MESSAGE,
  messagesKey,
  searchTrails,
  sendMessage,
} from './api';
import { Button, Icon, RoundButton } from '../ui';

const ATTACHMENTS = [
  { kind: 'trail', label: 'composer.attachTrail', AttachIcon: RouteIcon },
  { kind: 'plan', label: 'composer.attachPlan', AttachIcon: NoteIcon },
  { kind: 'photo', label: 'composer.attachPhoto', AttachIcon: CameraIcon },
] as const;

type Picked = { kind: 'trail' | 'plan' | 'photo'; id: string; name: string };

function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'rate_limited') return 'send.rateLimited';
    if (error.code === 'message_not_allowed') return 'send.notAllowed';
    if (error.code === 'share_limit_reached') return 'send.shareLimit';
    if (error.code === 'validation_error') return 'send.invalid';
    if (error.status === 403) return 'send.forbidden';
  }
  return 'send.failed';
}

function PlanPicker({ onPick }: { onPick: (item: Picked) => void }) {
  const t = useTranslations('community-messages');
  const plans = useQuery({
    queryKey: ['community', 'my-plans'],
    queryFn: ({ signal }) => listMyPlans(signal),
  });
  if (plans.isPending) return <p className="text-sm text-text-muted">{t('picker.loading')}</p>;
  if (plans.isError)
    return (
      <p role="alert" className="text-sm font-semibold text-critical-text">
        {t('picker.failed')}
      </p>
    );
  if (plans.data.items.length === 0)
    return <p className="text-sm text-text-muted">{t('picker.noPlans')}</p>;
  return (
    <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto p-0.5">
      {plans.data.items.map((plan) => (
        <li key={plan.id}>
          <Button
            icon={<Icon name="plan" className="size-4" />}
            type="button"
            variant="secondary"
            size="sm"
            className="max-w-full"
            onClick={() => onPick({ kind: 'plan', id: plan.id, name: plan.name })}
          >
            <span className="truncate">{plan.name}</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function PhotoPicker({ onPick }: { onPick: (item: Picked) => void }) {
  const t = useTranslations('community-messages');
  const me = useQuery({
    queryKey: ['community', 'me-id'],
    queryFn: ({ signal }) => getMyId(signal),
  });
  const userId = me.data?.id;
  const photos = useQuery({
    queryKey: ['community', 'my-photos', userId],
    queryFn: ({ signal }) => listMyPhotos(userId ?? '', signal),
    enabled: userId !== undefined,
  });
  if (me.isError || photos.isError) {
    return (
      <p role="alert" className="text-sm font-semibold text-critical-text">
        {t('picker.failed')}
      </p>
    );
  }
  if (!photos.data) return <p className="text-sm text-text-muted">{t('picker.loading')}</p>;
  if (photos.data.items.length === 0)
    return <p className="text-sm text-text-muted">{t('picker.noPhotos')}</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.data.items.map((photo) => (
        <li key={photo.id}>
          <button
            type="button"
            className="mt-press rounded-xl border border-border p-1 hover:shadow-card focus-visible:outline-2 focus-visible:outline-focus"
            aria-label={photo.alt_text ?? t('attachment.photo')}
            onClick={() =>
              onPick({ kind: 'photo', id: photo.id, name: photo.alt_text ?? t('attachment.photo') })
            }
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a small thumbnail from the media bucket */}
            <img
              src={photo.urls.thumb_400}
              alt=""
              loading="lazy"
              className="size-20 rounded-lg object-cover"
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

function TrailPicker({ onPick }: { onPick: (item: Picked) => void }) {
  const t = useTranslations('community-messages');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const results = useQuery({
    queryKey: ['community', 'trail-search', query],
    queryFn: ({ signal }) => searchTrails(query, signal),
    enabled: query.length >= 2,
  });
  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(text.trim());
        }}
      >
        <Input
          label={t('picker.trailSearch')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="flex-1"
        />
        <Button
          type="submit"
          variant="secondary"
          disabled={text.trim().length < 2}
          icon={<Icon name="search" className="size-[18px]" />}
        >
          {t('picker.search')}
        </Button>
      </form>
      {results.isError ? (
        <p role="alert" className="text-sm font-semibold text-critical-text">
          {t('picker.failed')}
        </p>
      ) : null}
      {results.data && results.data.items.length === 0 ? (
        <p className="text-sm text-text-muted">{t('picker.noTrails')}</p>
      ) : null}
      <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto p-0.5">
        {results.data?.items.map((trail) => (
          <li key={trail.id}>
            <Button
              icon={<Icon name="route" className="size-4" />}
              type="button"
              variant="secondary"
              size="sm"
              className="max-w-full"
              onClick={() => onPick({ kind: 'trail', id: trail.id, name: trail.name })}
            >
              <span className="truncate">{trail.name}</span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The box to write in: text, one trail or plan, and "vin cu mine?" for a plan. */
export function Composer({ conversationId }: { conversationId: string }) {
  const t = useTranslations('community-messages');
  const client = useQueryClient();
  const textId = useId();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [picker, setPicker] = useState<'trail' | 'plan' | 'photo' | null>(null);
  const [join, setJoin] = useState(false);

  const send = useMutation({
    mutationFn: () =>
      sendMessage(conversationId, {
        text: text.trim(),
        attachment: picked
          ? { kind: picked.kind satisfies Attachment['kind'], id: picked.id }
          : null,
        join: join && picked?.kind === 'plan',
      }),
    onSuccess: () => {
      setText('');
      setPicked(null);
      setJoin(false);
      setPicker(null);
      void client.invalidateQueries({ queryKey: messagesKey(conversationId) });
      void client.invalidateQueries({ queryKey: conversationsKey });
    },
  });

  const empty = text.trim() === '' && picked === null;
  return (
    <form
      className="flex flex-col gap-2 border-t border-border p-2.5 md:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty && !send.isPending) send.mutate();
      }}
    >
      {picker ? (
        <div className="community-inset community-rise p-3">
          {picker === 'plan' ? (
            <PlanPicker
              onPick={(item) => {
                setPicked(item);
                setPicker(null);
              }}
            />
          ) : null}
          {picker === 'photo' ? (
            <PhotoPicker
              onPick={(item) => {
                setPicked(item);
                setPicker(null);
                setJoin(false);
              }}
            />
          ) : null}
          {picker === 'trail' ? (
            <TrailPicker
              onPick={(item) => {
                setPicked(item);
                setPicker(null);
                setJoin(false);
              }}
            />
          ) : null}
        </div>
      ) : null}
      {picked ? (
        <div className="community-inset flex flex-col gap-1 py-1.5 pr-1.5 pl-4">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm">
              <span className="text-text-muted">{t(`attachment.${picked.kind}`)} · </span>
              <strong>{picked.name}</strong>
            </span>
            <RoundButton
              label={t('composer.removeAttachment')}
              icon={<Icon name="close" className="size-4" />}
              onClick={() => {
                setPicked(null);
                setJoin(false);
              }}
            />
          </div>
          {picked.kind === 'plan' ? (
            <>
              <label className="flex min-h-9 w-fit cursor-pointer items-center gap-2 text-sm font-semibold pointer-coarse:min-h-11">
                <input type="checkbox" checked={join} onChange={(e) => setJoin(e.target.checked)} />
                {t('composer.join')}
              </label>
              <p className="pr-3 pb-1.5 text-xs text-text-muted">{t('composer.planShared')}</p>
            </>
          ) : null}
        </div>
      ) : null}
      {send.isError ? <Callout variant="critical" title={t(errorKey(send.error))} /> : null}
      <div className="community-field flex flex-col">
        <label htmlFor={textId} className="sr-only">
          {t('composer.label')}
        </label>
        <textarea
          id={textId}
          rows={1}
          maxLength={MAX_MESSAGE}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter trimite; Shift+Enter rând nou; nu în timpul compoziției IME.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!empty && !send.isPending) send.mutate();
          }}
          placeholder={t('composer.placeholder')}
          className="field-sizing-content max-h-36 w-full resize-none bg-transparent px-4 pt-3 text-base text-text placeholder:text-text-muted focus-visible:outline-none"
        />
        <div className="flex items-center gap-0.5 p-1.5">
          {ATTACHMENTS.map(({ kind, label, AttachIcon }) => (
            <RoundButton
              key={kind}
              label={t(label)}
              icon={<AttachIcon size={20} />}
              aria-expanded={picker === kind}
              onClick={() => setPicker(picker === kind ? null : kind)}
            />
          ))}
          <Button
            type="submit"
            className="ml-auto"
            loading={send.isPending}
            disabled={empty}
            icon={<Icon name="send" className="size-[18px]" />}
          >
            {t('composer.send')}
          </Button>
        </div>
      </div>
      <p className="px-1 text-xs text-text-muted">{t('composer.privacy')}</p>
      <p role="status" aria-live="polite" className="sr-only">
        {send.isPending ? t('composer.sending') : send.isSuccess ? t('composer.sent') : ''}
      </p>
    </form>
  );
}

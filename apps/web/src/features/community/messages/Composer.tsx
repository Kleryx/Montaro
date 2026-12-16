'use client';

import { Button, Callout, CameraIcon, Input, NoteIcon, RouteIcon } from '@montaro/ui';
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

const ATTACH = 'px-3 text-sm aria-expanded:bg-surface-muted';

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
    <ul className="flex flex-wrap gap-2">
      {plans.data.items.map((plan) => (
        <li key={plan.id}>
          <Button
            type="button"
            variant="secondary"
            className="rounded-full"
            onClick={() => onPick({ kind: 'plan', id: plan.id, name: plan.name })}
          >
            {plan.name}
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
        <Button type="submit" variant="secondary" disabled={text.trim().length < 2}>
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
      <ul className="flex flex-wrap gap-2">
        {results.data?.items.map((trail) => (
          <li key={trail.id}>
            <Button
              type="button"
              variant="secondary"
              className="rounded-full"
              onClick={() => onPick({ kind: 'trail', id: trail.id, name: trail.name })}
            >
              {trail.name}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SendIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" />
    </svg>
  );
}

function SendSpinner() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      className="motion-safe:animate-spin"
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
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
      className="flex flex-col gap-2 border-t border-border bg-surface p-3 md:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty) send.mutate();
      }}
    >
      <label htmlFor={textId} className="sr-only">
        {t('composer.label')}
      </label>
      <textarea
        id={textId}
        rows={2}
        maxLength={MAX_MESSAGE}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t('composer.placeholder')}
        className="mt-ease w-full resize-none rounded-2xl border border-border-strong bg-surface px-4 py-3 text-base text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      <p className="text-sm text-text-muted">{t('composer.privacy')}</p>
      {picked ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="community-rise rounded-full border border-border bg-surface-muted px-3 py-1 text-sm font-semibold">
            {t(`attachment.${picked.kind}`)}: {picked.name}
          </span>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setPicked(null);
              setJoin(false);
            }}
          >
            {t('composer.removeAttachment')}
          </Button>
          {picked.kind === 'plan' ? (
            <label className="mt-ease flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-surface-muted">
              <input type="checkbox" checked={join} onChange={(e) => setJoin(e.target.checked)} />
              {t('composer.join')}
            </label>
          ) : null}
        </div>
      ) : null}
      {picked?.kind === 'plan' ? (
        <p className="text-sm text-text-muted">{t('composer.planShared')}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          aria-expanded={picker === 'trail'}
          icon={<RouteIcon size={18} />}
          className={ATTACH}
          onClick={() => setPicker(picker === 'trail' ? null : 'trail')}
        >
          {t('composer.attachTrail')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={picker === 'plan'}
          icon={<NoteIcon size={18} />}
          className={ATTACH}
          onClick={() => setPicker(picker === 'plan' ? null : 'plan')}
        >
          {t('composer.attachPlan')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={picker === 'photo'}
          icon={<CameraIcon size={18} />}
          className={ATTACH}
          onClick={() => setPicker(picker === 'photo' ? null : 'photo')}
        >
          {t('composer.attachPhoto')}
        </Button>
        <Button
          type="submit"
          className={`ml-auto mt-ease motion-safe:transition-transform ${empty ? 'motion-safe:scale-95' : 'community-pop'}`}
          disabled={empty || send.isPending}
          icon={send.isPending ? <SendSpinner /> : <SendIcon />}
        >
          {t('composer.send')}
        </Button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {send.isPending ? t('composer.sending') : send.isSuccess ? t('composer.sent') : ''}
      </p>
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
      {send.isError ? <Callout variant="critical" title={t(errorKey(send.error))} /> : null}
    </form>
  );
}

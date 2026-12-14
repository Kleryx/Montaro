'use client';

import { Button, Callout, SegmentedControl } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, type KeyboardEvent, type SyntheticEvent, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';

import { Link, usePathname } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { useAdminMe } from '../admin-shell/session';

import { createNote, pageContext } from './client';
import { useDictation } from './dictation';
import { NOTE_TYPES, type NoteType } from './schemas';

const SPEECH_LANG: Record<string, string> = { ro: 'ro-RO', en: 'en-US' };

function BugIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 2l1.88 1.88M14.12 3.88L16 2M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6z" />
      <path d="M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4M8 22h8" />
    </svg>
  );
}

function shownPath(href: string): string {
  try {
    const url = new URL(href);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return href;
  }
}

/** The pop-up: text (typed or dictated), the kind of note and the page it is written on. */
function NoteForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const t = useTranslations('feedback-notes');
  const locale = useLocale();
  const queryClient = useQueryClient();
  const textId = useId();
  const [text, setText] = useState('');
  const [type, setType] = useState<NoteType>('bug');
  const [href, setHref] = useState('');
  const dictation = useDictation(SPEECH_LANG[locale] ?? locale, text, setText);

  // The panel stays open while the page changes underneath, so the shown address follows it.
  const pathname = usePathname();
  useEffect(() => setHref(window.location.href), [pathname]);

  const save = useMutation({
    mutationFn: () => createNote({ type, text: text.trim(), ...pageContext(locale) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'feedback-notes'] });
      onSaved();
    },
  });

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!text.trim() || save.isPending) return;
    dictation.stop();
    save.mutate();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit();
  }

  const failure =
    save.error instanceof ApiError && save.error.code === 'rate_limited'
      ? t('errors.rateLimited')
      : save.error instanceof ApiError && (save.error.status === 401 || save.error.status === 403)
        ? t('errors.forbidden')
        : t('errors.saveFailed');

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <SegmentedControl
        label={t('form.type')}
        value={type}
        onValueChange={(value) => setType(value as NoteType)}
        options={NOTE_TYPES.map((value) => ({ value, label: t(`types.${value}`) }))}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={textId} className="text-sm font-medium">
          {t('form.text')}
        </label>
        <textarea
          id={textId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          maxLength={5000}
          rows={3}
          autoFocus
          placeholder={t('form.placeholder')}
          className="mt-ease w-full resize-y rounded-md border-[1.5px] border-border-strong bg-surface p-2 text-sm text-text outline-none focus:border-brand focus-visible:outline-none"
        />
      </div>
      {dictation.supported ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={dictation.listening ? 'danger' : 'secondary'}
            aria-pressed={dictation.listening}
            onClick={dictation.listening ? dictation.stop : dictation.start}
          >
            <MicIcon />
            {dictation.listening ? t('dictation.stop') : t('dictation.start')}
          </Button>
          <span role="status" className="text-sm text-text-muted">
            {dictation.listening ? t('dictation.listening') : ''}
          </span>
        </div>
      ) : null}
      {dictation.error ? (
        <Callout
          variant="warning"
          title={
            dictation.error === 'not-allowed' || dictation.error === 'service-not-allowed'
              ? t('dictation.denied')
              : t('dictation.failed')
          }
        />
      ) : null}
      <p className="text-xs text-text-muted break-all">
        {t('form.page')}: <span className="font-mono">{shownPath(href)}</span>
      </p>
      <div role="status">
        {save.isError ? <Callout variant="critical" title={failure} /> : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin/feedback"
          className="flex min-h-11 items-center text-sm underline underline-offset-4"
          onClick={onCancel}
        >
          {t('form.seeAll')}
        </Link>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t('form.cancel')}
          </Button>
          <Button type="submit" disabled={!text.trim() || save.isPending}>
            {save.isPending ? t('form.saving') : t('form.submit')}
          </Button>
        </div>
      </div>
    </form>
  );
}

/**
 * A small floating bug button, only for administrators, to note bugs and ideas while testing. It
 * opens a small panel in its corner that does not block the page: scrolling, clicking and moving
 * around the app keep working while a note is written. Escape or the button closes it.
 */
export function FeedbackButton() {
  const t = useTranslations('feedback-notes');
  const me = useAdminMe();
  const panelId = useId();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);

  // A native popover lives in the browser top layer: it is painted above every modal window,
  // whatever their z-index, and does not change them.
  useEffect(() => {
    if (!layer) return;
    try {
      layer.showPopover();
    } catch {
      // Already shown or popovers unsupported: the fixed z-index below is the fallback.
    }
    // An open modal marks the page behind it as hidden for screen readers; this button must stay.
    const keepVisible = () => {
      layer.removeAttribute('aria-hidden');
      layer.removeAttribute('data-aria-hidden');
    };
    keepVisible();
    const observer = new MutationObserver(keepVisible);
    observer.observe(layer, { attributes: true, attributeFilter: ['aria-hidden', 'data-aria-hidden'] });
    // A modal window closes on Escape through a listener on the document. Typing in the note must
    // not close the window behind it: the note takes the key first and only closes itself.
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && event.target instanceof Node && layer.contains(event.target)) {
        event.stopImmediatePropagation();
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onEscape, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', onEscape, true);
    };
  }, [layer]);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 3000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  const isAdmin = me.data?.roles.some((entry) => entry.role === 'admin' && !entry.scope) ?? false;
  if (!isAdmin) return null;

  // Interactions here must not reach the listeners a modal window keeps on the document (focus
  // trap, close on outside click, scroll lock), or the note could not be typed while it is open.
  const keepInside = {
    onFocus: (event: SyntheticEvent) => event.stopPropagation(),
    onPointerDown: (event: SyntheticEvent) => event.stopPropagation(),
    onWheel: (event: SyntheticEvent) => event.stopPropagation(),
    onTouchMove: (event: SyntheticEvent) => event.stopPropagation(),
  };

  return createPortal(
    <div
      ref={setLayer}
      popover="manual"
      {...keepInside}
      className="pointer-events-none fixed top-auto right-auto bottom-[calc(16px+env(safe-area-inset-bottom))] left-1/2 z-[100] m-0 flex h-auto w-auto -translate-x-1/2 flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 print:hidden"
    >
      {open ? (
        <section
          id={panelId}
          aria-labelledby={titleId}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
          className="pointer-events-auto flex max-h-[calc(100dvh-10rem)] w-[min(20rem,calc(100vw-2rem))] flex-col gap-2 overflow-y-auto rounded-card border border-border bg-surface p-3 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id={titleId} className="text-sm font-semibold">
              {t('title')}
            </h2>
            <button
              type="button"
              aria-label={t('form.close')}
              onClick={() => setOpen(false)}
              className="inline-flex size-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus"
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <NoteForm
            onSaved={() => {
              setOpen(false);
              setSaved(true);
            }}
            onCancel={() => setOpen(false)}
          />
        </section>
      ) : null}
      <div className="flex items-center gap-2">
        <span role="status" className="text-sm">
          {saved ? (
            <span className="pointer-events-auto rounded-full bg-surface px-3 py-1.5 font-medium text-text shadow-md">
              {t('saved')}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          aria-label={t('open')}
          title={t('open')}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((value) => !value)}
          className="mt-press pointer-events-auto inline-flex size-11 items-center justify-center rounded-full bg-brand text-on-brand shadow-lg hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <BugIcon />
        </button>
      </div>
    </div>,
    document.body,
  );
}

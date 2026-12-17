'use client';

import { Button, Tooltip, WatchIcon } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { type CourseSource, sendGarminCourse } from './client';
import { sendErrorKey } from './errors';
import { useGarminReady } from './useGarmin';

/**
 * "Send to Garmin": sends the route as a course only when the user presses it. Hidden unless
 * Garmin is connected and active; success and failure are both said in words.
 */
export function SendToGarmin({
  source,
  name,
  label,
  iconOnly = false,
}: {
  source: CourseSource;
  name: string;
  /** Accessible name that tells which route the button is for (lists have many). */
  label?: string;
  /**
   * A round icon button with the name in a tooltip (needs a `TooltipProvider` above). The result
   * is said in the tooltip and to screen readers, and the icon turns green or red.
   */
  iconOnly?: boolean;
}) {
  const t = useTranslations('device-send');
  const ready = useGarminReady();
  const send = useMutation({ mutationFn: () => sendGarminCourse(source, name) });
  if (!ready) return null;
  if (iconOnly) {
    const result = send.isPending
      ? t('sending')
      : send.isSuccess
        ? t('success')
        : send.isError
          ? t(`errors.${sendErrorKey(send.error)}`)
          : null;
    return (
      <>
        <Tooltip content={result ?? label ?? t('button')}>
          <button
            type="button"
            aria-label={label ?? t('button')}
            disabled={send.isPending}
            onClick={() => send.mutate()}
            className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 ${
              send.isSuccess ? 'text-[#2e9e5b]' : send.isError ? 'text-critical-text' : 'text-text'
            }`}
          >
            <WatchIcon />
          </button>
        </Tooltip>
        <span role="status" aria-live="polite" className="sr-only">
          {send.isPending ? '' : (result ?? '')}
        </span>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="secondary"
        aria-label={label}
        disabled={send.isPending}
        onClick={() => send.mutate()}
      >
        <WatchIcon />
        {send.isPending ? t('sending') : t('button')}
      </Button>
      <div role="status" aria-live="polite" className="text-sm">
        {send.isSuccess ? <p>{t('success')}</p> : null}
        {send.isError ? (
          <p role="alert" className="font-medium text-critical-text">
            {t(`errors.${sendErrorKey(send.error)}`)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

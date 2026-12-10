'use client';

import { Button, WatchIcon } from '@montaro/ui';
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
}: {
  source: CourseSource;
  name: string;
  /** Accessible name that tells which route the button is for (lists have many). */
  label?: string;
}) {
  const t = useTranslations('device-send');
  const ready = useGarminReady();
  const send = useMutation({ mutationFn: () => sendGarminCourse(source, name) });
  if (!ready) return null;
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

'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useId, useRef, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { type Activity, activityKey, importActivity } from './api';
import { PhotoInvite } from './PhotoInvite';

const KNOWN_ERRORS = ['invalid_file', 'missing_timestamps', 'file_too_large'] as const;

function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (error.status === 413) return 'file_too_large';
  if ((KNOWN_ERRORS as readonly string[]).includes(error.code)) return error.code;
  if (error.status === 0) return 'network';
  return 'generic';
}

/** "Import file": GPX, FIT or TCX, read by the server; opens the new activity. */
export function ImportButton() {
  const t = useTranslations('activities');
  const router = useRouter();
  const queryClient = useQueryClient();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [invited, setInvited] = useState<Activity | null>(null);

  const mutation = useMutation({
    mutationFn: importActivity,
    onSuccess: (activity) => {
      queryClient.setQueryData(activityKey(activity.id), activity);
      void queryClient.invalidateQueries({ queryKey: ['activities', 'list'] });
      // On a known trail, stay a moment to invite a photo; otherwise open the activity.
      if (activity.trail) setInvited(activity);
      else router.push(`/activities/${activity.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login?next=/activities');
      }
    },
  });

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) mutation.mutate(file);
  };

  const error = mutation.error;
  const duplicateId =
    error instanceof ApiError &&
    error.status === 409 &&
    typeof error.details.activity_id === 'string'
      ? error.details.activity_id
      : null;

  return (
    <div className="flex flex-col items-start gap-2">
      <input
        ref={input}
        id={inputId}
        type="file"
        accept=".gpx,.fit,.tcx"
        className="sr-only"
        tabIndex={-1}
        aria-label={t('import.label')}
        onChange={onChange}
      />
      <Button
        type="button"
        variant="secondary"
        disabled={mutation.isPending}
        onClick={() => input.current?.click()}
      >
        {mutation.isPending ? t('import.uploading') : t('import.button')}
      </Button>
      <p className="text-sm text-text-muted">{t('import.hint')}</p>
      {invited?.trail ? (
        <PhotoInvite
          activityId={invited.id}
          trail={invited.trail}
          onDismiss={() => router.push(`/activities/${invited.id}`)}
        />
      ) : null}
      {error && !(error instanceof ApiError && error.status === 401) ? (
        <Callout variant="critical" title={t('import.failed')}>
          {error instanceof ApiError && error.status === 409 ? (
            <>
              {t('import.errors.duplicate')}{' '}
              {duplicateId ? (
                <Link href={`/activities/${duplicateId}`} className="underline">
                  {t('import.openDuplicate')}
                </Link>
              ) : null}
            </>
          ) : (
            t(`import.errors.${errorKey(error)}`)
          )}
        </Callout>
      ) : null}
    </div>
  );
}

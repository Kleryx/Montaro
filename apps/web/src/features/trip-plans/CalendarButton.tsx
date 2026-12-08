'use client';

import { Button } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { downloadCalendar } from './client';

/** Downloads the .ics file of an active trip plan, to add it to a personal calendar. */
export function CalendarButton({ planId }: { planId: string }) {
  const t = useTranslations('trip-plans');
  const download = useMutation({
    mutationFn: async () => {
      const blob = await downloadCalendar(planId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'montaro-tura.ics';
      link.click();
      URL.revokeObjectURL(url);
    },
  });

  return (
    <>
      <Button variant="secondary" disabled={download.isPending} onClick={() => download.mutate()}>
        {download.isPending ? t('actions.addingToCalendar') : t('actions.addToCalendar')}
      </Button>
      {download.isError ? (
        <p role="alert" className="w-full font-medium text-critical-text">
          {t('errors.calendarFailed')}
        </p>
      ) : null}
    </>
  );
}

'use client';

import { Button } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { ApiError } from '@/lib/api';

import { downloadJournal } from './api';

/** "Download the PDF journal" on the owner's activity page. */
export function JournalButton({ activityId }: { activityId: string }) {
  const t = useTranslations('activity-journal');
  const download = useMutation({
    mutationFn: async () => {
      const { blob, name } = await downloadJournal(activityId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    },
  });

  let error: string | null = null;
  if (download.isError) {
    const status = download.error instanceof ApiError ? download.error.status : 0;
    error = status === 503 ? t('unavailable') : status === 404 ? t('notFound') : t('failed');
  }

  return (
    <div className="flex flex-col gap-1">
      <Button
        variant="secondary"
        className="min-h-11 self-start"
        onClick={() => download.mutate()}
        disabled={download.isPending}
        aria-busy={download.isPending}
      >
        {download.isPending ? t('preparing') : t('download')}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}

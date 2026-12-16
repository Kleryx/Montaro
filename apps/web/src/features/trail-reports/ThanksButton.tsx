'use client';

import { Button } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import {
  errorKey,
  fetchThanksStatus,
  giveThanks,
  takeThanksBack,
  thanksStatusKey,
} from '@/features/community/partners/api';
import { RulesGate } from '@/features/community/safety/RulesGate';
import { useSession } from '@/lib/session';

/**
 * "Thank you, hiker" for a condition report. It shows only whether you thanked it: no count per
 * report and no ranking. Hidden for your own report and for signed-out visitors.
 */
export function ThanksButton({ reportId }: { reportId: string }) {
  const t = useTranslations('community-partners');
  const { user } = useSession();
  const client = useQueryClient();
  const key = thanksStatusKey([reportId]);
  const status = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchThanksStatus([reportId], signal),
    enabled: user !== null,
  });
  const toggle = useMutation({
    mutationFn: (thanked: boolean) => (thanked ? takeThanksBack(reportId) : giveThanks(reportId)),
    onSuccess: () => void client.invalidateQueries({ queryKey: key }),
  });

  const row = status.data?.items[0];
  if (user === null || row === undefined || row.own) return null;
  return (
    <RulesGate>
      {(request) => (
        <div className="flex flex-col items-start gap-1">
          <Button
            variant={row.thanked ? 'secondary' : 'ghost'}
            aria-pressed={row.thanked}
            disabled={toggle.isPending}
            onClick={() => request(() => toggle.mutate(row.thanked))}
          >
            {row.thanked ? t('thanks.done') : t('thanks.action')}
          </Button>
          {toggle.isError ? (
            <p role="alert" className="text-sm font-medium text-critical-text">
              {t(`errors.${errorKey(toggle.error)}`)}
            </p>
          ) : null}
        </div>
      )}
    </RulesGate>
  );
}

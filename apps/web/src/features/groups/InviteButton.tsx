'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { createInvite } from './client';

/** "Copy the invitation": makes a link valid for 7 days and copies it; the link is shown too. */
export function InviteButton({ groupId }: { groupId: string }) {
  const t = useTranslations('groups');
  const format = useFormatter();
  const [copied, setCopied] = useState<boolean | null>(null);
  const invite = useMutation({
    mutationFn: async () => {
      const created = await createInvite(groupId);
      let ok = false;
      try {
        await navigator.clipboard.writeText(created.invite_url);
        ok = true;
      } catch {
        ok = false;
      }
      setCopied(ok);
      return created;
    },
  });

  return (
    <section aria-labelledby="group-invite" className="flex flex-col gap-2">
      <h2 id="group-invite" className="text-xl font-semibold">
        {t('invite.title')}
      </h2>
      <p>{t('invite.text')}</p>
      <div>
        <Button onClick={() => invite.mutate()} disabled={invite.isPending}>
          {t('invite.copy')}
        </Button>
      </div>
      {invite.isError ? <Callout variant="critical" title={t('errors.inviteFailed')} /> : null}
      {invite.data ? (
        <div className="flex flex-col gap-2">
          <p role="status">
            {copied ? t('invite.copied') : t('invite.copyFailed')}{' '}
            {t('invite.expires', {
              date: format.dateTime(new Date(invite.data.expires_at), {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
          </p>
          <Input label={t('invite.link')} readOnly value={invite.data.invite_url} />
        </div>
      ) : null}
    </section>
  );
}

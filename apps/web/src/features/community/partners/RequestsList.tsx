'use client';

import { Badge, Callout } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { decideRequest, errorKey, fetchRequests, toursKey } from './api';
import { Avatar } from '../shared';
import { Button, Icon, QuietNote, SectionTitle } from '../ui';

/** For the author: who asked to join, with accept and decline. Accepting shows the meeting place to that person. */
export function RequestsList({ tourId }: { tourId: string }) {
  const t = useTranslations('community-partners');
  const client = useQueryClient();
  const key = [...toursKey, 'requests', tourId] as const;
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => fetchRequests(tourId, signal) });
  const decide = useMutation({
    mutationFn: (vars: { id: string; status: 'accepted' | 'declined' }) =>
      decideRequest(tourId, vars.id, vars.status),
    onSettled: () => void client.invalidateQueries({ queryKey: toursKey }),
  });

  return (
    <section aria-labelledby={`req-${tourId}`} className="flex flex-col gap-2">
      <SectionTitle level={3} id={`req-${tourId}`} icon="inbox" tone="people">
        {t('requests.title')}
      </SectionTitle>
      {query.isPending ? <p role="status">{t('loading')}</p> : null}
      {query.isError ? (
        <Callout variant="critical" title={t('requests.failed')}>
          {t(`errors.${errorKey(query.error)}`)}
        </Callout>
      ) : null}
      {query.data && query.data.items.length === 0 ? (
        <QuietNote icon="inbox">{t('requests.none')}</QuietNote>
      ) : null}
      {decide.isError ? (
        <Callout variant="critical" title={t('requests.decideFailed')}>
          {t(`errors.${errorKey(decide.error)}`)}
        </Callout>
      ) : null}
      <ul className="flex flex-col gap-2">
        {query.data?.items.map((request) => (
          <li
            key={request.id}
            className="community-rise community-inset flex list-none flex-col gap-3 p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Avatar author={request.user} size={36} />
              <strong className="min-w-0 flex-1 truncate">{request.user.display_name || t('unknown')}</strong>
              <Badge tone={request.status === 'accepted' ? 'accent' : 'neutral'} className="gap-1">
                <Icon
                  name={
                    request.status === 'accepted'
                      ? 'check'
                      : request.status === 'pending'
                        ? 'clock'
                        : 'close'
                  }
                  className="size-3.5"
                />
                {t(`requests.status.${request.status}`)}
              </Badge>
            </div>
            {request.message ? <p className="whitespace-pre-line text-sm">{request.message}</p> : null}
            <div className="flex flex-wrap gap-2">
              {request.status === 'pending' ? (
                <Button
                  icon={<Icon name="check" className="size-4" />}
                  size="sm"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: request.id, status: 'accepted' })}
                >
                  {t('requests.accept')}
                </Button>
              ) : null}
              {request.status === 'pending' || request.status === 'accepted' ? (
                <Button
                  icon={<Icon name="close" className="size-4" />}
                  variant="secondary"
                  size="sm"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: request.id, status: 'declined' })}
                >
                  {request.status === 'accepted' ? t('requests.remove') : t('requests.decline')}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

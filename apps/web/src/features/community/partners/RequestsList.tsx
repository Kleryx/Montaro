'use client';

import { Badge, Button, Callout } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { decideRequest, errorKey, fetchRequests, toursKey } from './api';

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
      <h3 id={`req-${tourId}`} className="text-lg font-semibold">
        {t('requests.title')}
      </h3>
      {query.isPending ? <p role="status">{t('loading')}</p> : null}
      {query.isError ? (
        <Callout variant="critical" title={t('requests.failed')}>
          {t(`errors.${errorKey(query.error)}`)}
        </Callout>
      ) : null}
      {query.data && query.data.items.length === 0 ? (
        <p className="text-sm text-text-muted">{t('requests.none')}</p>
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
            className="community-rise flex flex-col gap-2 rounded-card border border-border bg-surface p-3 shadow-card list-none"
          >
            <div className="flex flex-wrap items-center gap-2">
              <strong>{request.user.display_name || t('unknown')}</strong>
              <Badge tone={request.status === 'accepted' ? 'brand' : 'neutral'}>
                {t(`requests.status.${request.status}`)}
              </Badge>
            </div>
            {request.message ? <p className="whitespace-pre-line text-sm">{request.message}</p> : null}
            <div className="flex flex-wrap gap-2">
              {request.status === 'pending' ? (
                <Button
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: request.id, status: 'accepted' })}
                >
                  {t('requests.accept')}
                </Button>
              ) : null}
              {request.status === 'pending' || request.status === 'accepted' ? (
                <Button
                  variant="secondary"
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

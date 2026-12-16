'use client';

import { Badge, Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';

import { ShareOnward } from '@/features/community/share/ShareOnward';
import { fetchMe, meQueryKey } from '@/features/auth/client';
import { fetchPlace, placeKey } from '@/features/places/client';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  daysSince,
  fetchHutProgram,
  fetchHutStatus,
  hutProgramKey,
  hutStatusKey,
  isHutCategory,
} from './api';
import { HutProgramDetails, HutProgramForm } from './HutProgram';
import { HutStatusForm } from './HutStatusForm';
import { hutClaimText } from './messages';

/**
 * Slot of the place page: what the hut keeper declared (open or closed, water, a note) and how
 * old it is. Other places show nothing. The place itself is read from the page's query cache.
 */
export function HutStatusSection({ placeId }: { placeId: string }) {
  const place = useQuery({
    queryKey: placeKey(placeId),
    queryFn: ({ signal }) => fetchPlace(placeId, signal),
    retry: false,
    staleTime: Infinity,
  });
  if (!place.data) return null;
  const { category, id, name } = place.data;
  // "Send onward" lives here because this is the slot every place page already mounts: it covers
  // peaks (which have no slot of their own) and huts.
  const share =
    category === 'peak' || isHutCategory(category) ? (
      <div>
        <ShareOnward
          place={{ kind: category === 'peak' ? 'peak' : 'hut', id, name: name ?? '' }}
        />
      </div>
    ) : null;
  if (!isHutCategory(category)) return share;
  return (
    <>
      {share}
      <HutStatusBlock placeId={placeId} />
    </>
  );
}

const ICONS = { open: '✓', closed: '✕', unknown: '?' } as const;

function HutStatusBlock({ placeId }: { placeId: string }) {
  const t = useTranslations('hut-status');
  const locale = useLocale();
  const query = useQuery({
    queryKey: hutStatusKey(placeId),
    queryFn: ({ signal }) => fetchHutStatus(placeId, signal),
    retry: false,
  });
  const me = useQuery({
    queryKey: meQueryKey,
    queryFn: ({ signal }) => fetchMe(signal),
    retry: false,
    staleTime: 60_000,
  });
  const canEdit =
    me.data?.roles.some(
      (r) =>
        r.role === 'admin' ||
        (r.role === 'hut_keeper' && r.scope?.type === 'poi' && r.scope.id === placeId),
    ) ?? false;

  let body;
  if (query.isPending) {
    body = <p role="status">{t('loading')}</p>;
  } else if (query.isError) {
    body = (
      <div className="flex flex-col gap-2">
        <Callout
          variant="warning"
          title={
            query.error instanceof ApiError && query.error.status === 404
              ? t('errors.notFound')
              : t('errors.load')
          }
        />
        <Button className="self-start" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  } else {
    const data = query.data;
    body = (
      <>
        <dl className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <dt className="font-medium">{t('statusLabel')}</dt>
            <dd>
              <Badge tone={data.status === 'open' ? 'brand' : 'neutral'}>
                <span aria-hidden="true">{ICONS[data.status]} </span>
                {t(`status.${data.status}`)}
              </Badge>
            </dd>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <dt className="font-medium">{t('waterLabel')}</dt>
            <dd>{t(`water.${data.water}`)}</dd>
          </div>
          {data.note ? (
            <div className="flex flex-wrap items-baseline gap-2">
              <dt className="font-medium">{t('noteLabel')}</dt>
              <dd>{data.note}</dd>
            </div>
          ) : null}
        </dl>
        {data.stale ? (
          <p>{t('stale')}</p>
        ) : data.updated_at ? (
          <p className="text-sm text-text-muted">
            {t('updatedAgo', { days: daysSince(data.updated_at) })}
          </p>
        ) : (
          <p className="text-sm text-text-muted">{t('noDeclaration')}</p>
        )}
        {canEdit ? <HutStatusForm placeId={placeId} current={data} /> : null}
      </>
    );
  }

  return (
    <section aria-labelledby="hut-status-title" className="flex flex-col gap-3">
      <h2 id="hut-status-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm">{t('notice')}</p>
      {body}
      <HutProgramBlock placeId={placeId} canEdit={canEdit} />
      {!canEdit && !me.isPending ? (
        <div className="flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
          <h3 className="font-semibold">{hutClaimText(locale, 'claimTitle')}</h3>
          <p>{hutClaimText(locale, 'claimBody')}</p>
          <Link href="/account/organization" className="self-start underline underline-offset-4">
            {hutClaimText(locale, 'claimLink')}
          </Link>
        </div>
      ) : null}
    </section>
  );
}

/** The schedule (#793): from public sources, or set by the keeper with the form. */
function HutProgramBlock({ placeId, canEdit }: { placeId: string; canEdit: boolean }) {
  const t = useTranslations('hut-status');
  const query = useQuery({
    queryKey: hutProgramKey(placeId),
    queryFn: ({ signal }) => fetchHutProgram(placeId, signal),
    retry: false,
  });
  if (query.isPending) return null;
  if (query.isError) {
    return <Callout variant="warning" title={t('program.loadFailed')} />;
  }
  return (
    <div className="flex flex-col gap-3">
      {query.data ? (
        <HutProgramDetails program={query.data} />
      ) : (
        <p className="text-sm text-text-muted">{t('program.none')}</p>
      )}
      {canEdit ? <HutProgramForm placeId={placeId} current={query.data} /> : null}
    </div>
  );
}

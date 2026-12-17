'use client';

import { Callout, EmptyState } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import { groupsKey, listGroups } from './client';
import { GroupsGate } from './GroupsGate';
import { NoTrackingNotice } from './NoTrackingNotice';
import { summaryName } from './schemas';

function GroupList() {
  const t = useTranslations('groups');
  const format = useFormatter();
  const query = useQuery({
    queryKey: groupsKey,
    queryFn: ({ signal }) => listGroups(signal),
    retry: false,
  });

  if (query.isPending) return <p role="status">{t('list.loading')}</p>;
  if (query.isError) return <Callout variant="critical" title={t('errors.listFailed')} />;
  if (query.data.items.length === 0) {
    return <EmptyState title={t('list.empty')} illustration="/illustrations/groups.svg" />;
  }
  return (
    <ul className="flex flex-col gap-3">
      {query.data.items.map((group) => {
        const where = summaryName(group.trail) ?? summaryName(group.plan);
        return (
          <li key={group.id}>
            <article
              aria-labelledby={`group-${group.id}`}
              className="rounded-md border border-border-strong bg-surface p-4"
            >
              <h3 id={`group-${group.id}`} className="text-lg font-semibold">
                <Link href={`/groups/${group.id}`} className="underline">
                  {group.name}
                </Link>
              </h3>
              <p>
                {format.dateTime(new Date(group.start_at), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </p>
              {where ? <p>{where}</p> : null}
              <p className="text-sm text-text-muted">
                {t('list.members', { count: group.members.length })}
              </p>
            </article>
          </li>
        );
      })}
    </ul>
  );
}

/** `/groups`: my group tours. */
export function GroupsPage() {
  const t = useTranslations('groups');
  const publicToursLabel = useLocale() === 'en' ? 'Public group tours' : 'Ture de grup publice';
  return (
    <GroupsGate next="/groups">
      {() => (
        <div className="mx-auto flex max-w-page flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold">{t('title')}</h1>
            <Link
              href="/groups/new"
              className="inline-flex h-11 items-center rounded-md bg-brand px-4 font-medium text-on-brand"
            >
              {t('list.create')}
            </Link>
          </div>
          <p>
            <Link href="/groups/tours" className="underline">
              {publicToursLabel}
            </Link>
          </p>
          <NoTrackingNotice />
          <GroupList />
        </div>
      )}
    </GroupsGate>
  );
}

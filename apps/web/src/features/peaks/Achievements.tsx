'use client';

import { Button, Callout, Select, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { achievementsKey, fetchAchievements, type MyAchievement } from './api';
import { Badge } from './Badge';

type Status = 'all' | 'unlocked' | 'locked';

function AchievementCard({ item, isNew }: { item: MyAchievement; isNew: boolean }) {
  const t = useTranslations('achievements');
  const format = useFormatter();
  const unlocked = item.unlocked_at !== null;
  const name = t(`items.${item.id}.name`);
  const unit = t(`units.${item.unit}`);
  const progress = t('progress', {
    current: format.number(item.current, { maximumFractionDigits: 1 }),
    target: format.number(item.target),
    unit,
  }).trim();
  return (
    <li
      className={`flex gap-3 rounded-md border p-3 ${
        unlocked ? 'border-border' : 'border-border opacity-80'
      }`}
    >
      <Badge
        group={item.group}
        tier={item.tier}
        unlocked={unlocked}
        progress={item.target > 0 ? item.current / item.target : 0}
        label={`${name}, ${t(`tiers.${item.tier}`)}, ${unlocked ? t('unlocked') : t('locked')}`}
      />
      <div className="flex min-w-0 flex-col gap-1">
        <span className="font-semibold">
          {name}
          {isNew ? (
            <span className="ml-2 rounded bg-surface-muted px-1.5 py-0.5 text-xs font-semibold">
              {t('new')}
            </span>
          ) : null}
        </span>
        <span className="text-sm text-text-muted">{t(`items.${item.id}.description`)}</span>
        <span className="text-sm">
          {unlocked && item.unlocked_at
            ? t('unlockedOn', {
                date: format.dateTime(new Date(item.unlocked_at), { dateStyle: 'medium' }),
              })
            : progress}
        </span>
      </div>
    </li>
  );
}

/** The user's own achievements, with badges and progress. Private: no ranking, nothing public. */
export function Achievements() {
  const t = useTranslations('achievements');
  const [group, setGroup] = useState('');
  const [status, setStatus] = useState<Status>('all');
  const [newIds, setNewIds] = useState<ReadonlySet<string>>(new Set());

  const query = useQuery({
    queryKey: achievementsKey,
    queryFn: ({ signal }) => fetchAchievements(signal),
  });
  const data = query.data;
  useEffect(() => {
    if (!data) return;
    const fresh = data.items.filter((i) => i.is_new).map((i) => i.id);
    if (fresh.length > 0) setNewIds((prev) => new Set([...prev, ...fresh]));
  }, [data]);

  // The peaks page already sends anonymous visitors to the login.
  if (query.error instanceof ApiError && query.error.status === 401) return null;

  let body;
  if (query.isPending) {
    body = <Skeleton className="h-48" label={t('loading')} />;
  } else if (query.isError) {
    body = (
      <Callout variant="critical" title={t('loadFailed')}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  } else {
    const groups = Array.from(new Set(query.data.items.map((i) => i.group)));
    const shown = query.data.items.filter(
      (i) =>
        (group === '' || i.group === group) &&
        (status === 'all' || (status === 'unlocked') === (i.unlocked_at !== null)),
    );
    body = (
      <>
        {newIds.size > 0 ? (
          <Callout variant="info" title={t('newBanner', { count: newIds.size })} />
        ) : null}
        <p className="font-medium">
          {t('summary', { unlocked: query.data.unlocked, total: query.data.total })}
        </p>
        <div className="flex flex-wrap gap-3">
          <Select
            label={t('filter')}
            value={group}
            onValueChange={setGroup}
            options={[
              { value: '', label: t('all') },
              ...groups.map((g) => ({ value: g, label: t(`groups.${g}.name`) })),
            ]}
          />
          <Select
            label={t('status')}
            value={status}
            onValueChange={(value) => setStatus(value as Status)}
            options={[
              { value: 'all', label: t('statusAll') },
              { value: 'unlocked', label: t('statusUnlocked') },
              { value: 'locked', label: t('statusLocked') },
            ]}
          />
        </div>
        {group !== '' ? (
          <p className="text-sm text-text-muted">{t(`groups.${group}.description`)}</p>
        ) : null}
        {shown.length === 0 ? (
          <p>{t('empty')}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {shown.map((item) => (
              <AchievementCard key={item.id} item={item} isNew={newIds.has(item.id)} />
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="achievements-title" className="flex flex-col gap-3">
      <h2 id="achievements-title" className="text-xl font-bold">
        {t('title')}
      </h2>
      <p className="text-sm text-text-muted">{t('intro')}</p>
      <Link href="/activities?tab=peaks" className="self-start text-sm font-medium underline">
        {t('peaksLink')}
      </Link>
      <div aria-live="polite" className="flex flex-col gap-3">
        {body}
      </div>
    </section>
  );
}

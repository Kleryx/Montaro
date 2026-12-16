'use client';

import { Badge as Chip, Button, Callout, Skeleton, UnknownValue } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Badge } from '@/features/peaks/Badge';
import type { AchievementTier } from '@/features/peaks/api';
import { setBlocked } from '@/features/community/safety/client';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  fetchPublicProfile,
  type PublicProfile,
  profileKey,
  type RecentTrip,
  setFollow,
} from './profile-api';
import { ProfileFriendActions } from './friends/ProfileFriendActions';
import { ThanksProfile } from './partners/ThanksProfile';
import { Avatar } from './shared';

const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'special'] as const;
const isTier = (value: string): value is AchievementTier => (TIERS as readonly string[]).includes(value);

function Actions({ profile }: { profile: PublicProfile }) {
  const t = useTranslations('community-profile');
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const refresh = () => {
    setFailed(false);
    void queryClient.invalidateQueries({ queryKey: profileKey(profile.handle) });
  };
  const follow = useMutation({
    mutationFn: () => setFollow(profile.user.id, !profile.following),
    onSuccess: refresh,
    onError: () => setFailed(true),
  });
  const block = useMutation({
    mutationFn: () => setBlocked(profile.user.id, !profile.blocked),
    onSuccess: refresh,
    onError: () => setFailed(true),
  });
  if (profile.is_self) {
    return (
      <Button asChild variant="secondary">
        <Link href="/account/privacy">{t('profile.editOwn')}</Link>
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {profile.can_follow || profile.following ? (
          <Button
            variant={profile.following ? 'secondary' : 'primary'}
            disabled={follow.isPending}
            aria-pressed={profile.following}
            onClick={() => follow.mutate()}
          >
            {profile.following ? t('profile.following') : t('profile.follow')}
          </Button>
        ) : (
          <p className="flex min-h-11 items-center text-text-muted">
            {profile.blocked ? t('profile.blockedByYou') : t('profile.noFollowers')}
          </p>
        )}
        {profile.blocked ? null : (
          <ProfileFriendActions
            userId={profile.user.id}
            handle={profile.handle}
            following={profile.following}
          />
        )}
        <Button variant="ghost" disabled={block.isPending} onClick={() => block.mutate()}>
          {profile.blocked ? t('profile.unblock') : t('profile.block')}
        </Button>
      </div>
      {failed ? <Callout variant="critical" title={t('profile.actionError')} /> : null}
    </div>
  );
}

function Showcase({ items }: { items: NonNullable<PublicProfile['showcase']> }) {
  const t = useTranslations('community-profile');
  const names = useTranslations('achievements');
  const format = useFormatter();
  if (items.length === 0) return <p className="text-text-muted">{t('profile.showcaseEmpty')}</p>;
  return (
    <ul className="flex flex-wrap gap-4">
      {items.map((item) => {
        const name = names(`items.${item.id}.name`);
        const tier = isTier(item.tier) ? item.tier : 'special';
        return (
          <li
            key={item.id}
            className="mt-ease flex w-32 flex-col items-center gap-2 rounded-card p-2 text-center motion-safe:hover:-translate-y-0.5 hover:bg-surface-muted"
          >
            <Badge group={item.group} tier={tier} unlocked progress={1} label={`${name}, ${names(`tiers.${tier}`)}`} />
            <span className="font-semibold">{name}</span>
            <span className="text-sm text-text-muted">
              {t('profile.unlockedOn', {
                date: format.dateTime(new Date(item.unlocked_at), { dateStyle: 'medium' }),
              })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Trip({ trip }: { trip: RecentTrip }) {
  const t = useTranslations('community-profile');
  const format = useFormatter();
  const stats = trip.share?.stats ?? null;
  const unknown = <UnknownValue label={t('unknown')} />;
  return (
    <li className="mt-ease flex flex-col gap-1 rounded-card border border-border bg-surface p-4 shadow-card hover:shadow-raised">
      <p className="font-semibold">{trip.ref?.name ?? t('profile.tripUnnamed')}</p>
      <p className="text-sm text-text-muted">
        {format.dateTime(new Date(trip.share?.day ?? trip.created_at), { dateStyle: 'medium' })}
      </p>
      {trip.text ? <p>{trip.text}</p> : null}
      {trip.share?.stats ? (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-1">
            <dt className="text-text-muted">{t('profile.distance')}</dt>
            <dd>
              {stats?.distance_m == null
                ? unknown
                : `${format.number(stats.distance_m / 1000, { maximumFractionDigits: 1 })} km`}
            </dd>
          </div>
          <div className="flex gap-1">
            <dt className="text-text-muted">{t('profile.ascent')}</dt>
            <dd>
              {stats?.ascent_m == null
                ? unknown
                : `${format.number(Math.round(stats.ascent_m))} m`}
            </dd>
          </div>
        </dl>
      ) : null}
    </li>
  );
}

function Content({ profile }: { profile: PublicProfile }) {
  const t = useTranslations('community-profile');
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-8 p-4 md:p-6">
      <header className="community-rise overflow-hidden rounded-card border border-border bg-surface shadow-card">
        <div aria-hidden="true" className="h-24 bg-gradient-to-br from-brand/30 via-brand/10 to-transparent sm:h-32" />
        <div className="flex flex-wrap items-end gap-4 px-4 pb-5 sm:px-6">
          <div className="-mt-12 rounded-full bg-surface p-1 sm:-mt-14">
            <Avatar author={profile.user} size={96} ring />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="truncate text-3xl font-bold tracking-tight">{profile.user.display_name}</h1>
            <p className="text-text-muted">@{profile.handle}</p>
            {profile.follower_count !== null ? (
              <p className="inline-flex w-fit items-center rounded-full bg-surface-muted px-3 py-1 text-sm font-semibold">
                {t('profile.followers', { count: profile.follower_count })}
              </p>
            ) : null}
          </div>
          <Actions profile={profile} />
        </div>
      </header>
      {profile.is_self ? <Callout variant="info" title={t('profile.selfNote')} /> : null}
      <ThanksProfile userId={profile.user.id} isSelf={profile.is_self} />
      {profile.bio ? <p className="whitespace-pre-line">{profile.bio}</p> : null}
      {profile.regions && profile.regions.length > 0 ? (
        <section aria-labelledby="profile-regions" className="flex flex-col gap-2">
          <h2 id="profile-regions" className="text-xl font-semibold">
            {t('profile.regions')}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {profile.regions.map((region) => (
              <li key={region.id}>
                <Chip>{region.name}</Chip>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {profile.showcase !== null ? (
        <section aria-labelledby="profile-showcase" className="flex flex-col gap-3">
          <h2 id="profile-showcase" className="text-xl font-semibold">
            {t('profile.showcase')}
          </h2>
          <Showcase items={profile.showcase} />
        </section>
      ) : null}
      {profile.recent_trips !== null ? (
        <section aria-labelledby="profile-trips" className="flex flex-col gap-3">
          <h2 id="profile-trips" className="text-xl font-semibold">
            {t('profile.recentTrips')}
          </h2>
          {profile.recent_trips.length === 0 ? (
            <p className="text-text-muted">{t('profile.tripsEmpty')}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {profile.recent_trips.map((trip) => (
                <Trip key={trip.id} trip={trip} />
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </article>
  );
}

/** The public profile `/community/u/<handle>` (#1337): only what the person chose to share. */
export function ProfilePage({ handle }: { handle: string }) {
  const t = useTranslations('community-profile');
  const query = useQuery({
    queryKey: profileKey(handle),
    queryFn: ({ signal }) => fetchPublicProfile(handle, signal),
    retry: (count, error) => !(error instanceof ApiError && [401, 404].includes(error.status)) && count < 2,
  });
  if (query.isPending) {
    return (
      <div className="community-shimmer mx-auto flex max-w-3xl flex-col gap-4 p-4 md:p-6">
        <Skeleton className="h-40 rounded-card" label={t('profile.loading')} />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-24" />
      </div>
    );
  }
  if (query.isError) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-3 p-6">
        <Callout
          variant={status === 404 ? 'info' : 'critical'}
          title={
            status === 404
              ? t('profile.notFound')
              : status === 401
                ? t('profile.loginRequired')
                : t('profile.loadError')
          }
        >
          {status === 401 ? (
            <Link href={`/login?next=${encodeURIComponent(`/community/u/${handle}`)}`} className="underline">
              {t('profile.login')}
            </Link>
          ) : null}
        </Callout>
      </div>
    );
  }
  return <Content profile={query.data} />;
}

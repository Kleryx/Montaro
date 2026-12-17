'use client';

import { Callout, Skeleton, UnknownValue } from '@montaro/ui';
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
import { CommunityShell } from './CommunityShell';
import { ProfileFriendActions } from './friends/ProfileFriendActions';
import { ThanksProfile } from './partners/ThanksProfile';
import { Avatar } from './shared';
import {
  Button,
  cardClass,
  ConfirmDialog,
  Detail,
  EmptyState,
  Icon,
  LoadError,
  LoginCard,
  pageClass,
  QuietNote,
  SectionTitle,
} from './ui';

const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'special'] as const;
const isTier = (value: string): value is AchievementTier => (TIERS as readonly string[]).includes(value);

function Actions({ profile }: { profile: PublicProfile }) {
  const t = useTranslations('community-profile');
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const refresh = () => {
    setFailed(false);
    setConfirming(false);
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
      <Button
        asChild
        variant="secondary"
        className="self-start"
        icon={<Icon name="edit" className="size-[18px]" />}
      >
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
            loading={follow.isPending}
            icon={<Icon name={profile.following ? 'check' : 'plus'} className="size-[18px]" />}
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
        <Button
          variant={profile.blocked ? 'secondary' : 'ghost'}
          icon={<Icon name={profile.blocked ? 'unlock' : 'block'} className="size-[18px]" />}
          loading={block.isPending}
          // Unblocking is easy to take back; blocking ends the friendship and the chats, so it asks.
          onClick={() => (profile.blocked ? block.mutate() : setConfirming(true))}
        >
          {profile.blocked ? t('profile.unblock') : t('profile.block')}
        </Button>
      </div>
      {failed && !confirming ? (
        <Callout variant="critical" title={t('profile.actionError')} />
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('profile.blockConfirm.title', { name: profile.user.display_name })}
        text={t('profile.blockConfirm.text')}
        confirm={t('profile.block')}
        icon="block"
        cancel={t('profile.blockConfirm.cancel')}
        pending={block.isPending}
        error={block.isError ? t('profile.actionError') : null}
        onConfirm={() => block.mutate()}
      />
    </div>
  );
}

function Showcase({ items }: { items: NonNullable<PublicProfile['showcase']> }) {
  const t = useTranslations('community-profile');
  const names = useTranslations('achievements');
  const format = useFormatter();
  if (items.length === 0) return <QuietNote icon="medal">{t('profile.showcaseEmpty')}</QuietNote>;
  return (
    <ul className="flex flex-wrap gap-3">
      {items.map((item) => {
        const name = names(`items.${item.id}.name`);
        const tier = isTier(item.tier) ? item.tier : 'special';
        return (
          <li
            key={item.id}
            className="community-inset flex w-36 flex-col items-center gap-2 p-4 text-center"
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
    <li className="community-inset flex flex-col gap-2 p-4">
      <p className="font-semibold">{trip.ref?.name ?? t('profile.tripUnnamed')}</p>
      <p className="text-sm text-text-muted">
        <Detail icon="calendar">
          {format.dateTime(new Date(trip.share?.day ?? trip.created_at), { dateStyle: 'medium' })}
        </Detail>
      </p>
      {trip.text ? <p>{trip.text}</p> : null}
      {trip.share?.stats ? (
        <dl className="grid grid-cols-2 gap-2 text-center sm:max-w-sm">
          <div className="rounded-xl bg-surface px-2 py-2.5">
            <dt className="text-xs text-text-muted">
              <Detail icon="ruler">{t('profile.distance')}</Detail>
            </dt>
            <dd className="text-lg font-bold tabular-nums">
              {stats?.distance_m == null
                ? unknown
                : `${format.number(stats.distance_m / 1000, { maximumFractionDigits: 1 })} km`}
            </dd>
          </div>
          <div className="rounded-xl bg-surface px-2 py-2.5">
            <dt className="text-xs text-text-muted">
              <Detail icon="ascent">{t('profile.ascent')}</Detail>
            </dt>
            <dd className="text-lg font-bold tabular-nums">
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
    <article className={`${pageClass} max-w-3xl`}>
      <header className={`${cardClass} community-rise overflow-hidden`}>
        <div aria-hidden="true" className="community-cover h-32 sm:h-44" />
        <div className="flex flex-col gap-4 px-4 pb-5 sm:px-6 sm:pb-6">
          <div className="-mt-14 w-fit sm:-mt-16">
            <Avatar author={profile.user} size={112} ring />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl font-bold tracking-tight break-words sm:text-3xl">
              {profile.user.display_name}
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-text-muted">
              <span className="break-all">@{profile.handle}</span>
              {profile.follower_count !== null ? (
                <span className="font-semibold text-text">
                  <Detail icon="people">
                    {t('profile.followers', { count: profile.follower_count })}
                  </Detail>
                </span>
              ) : null}
            </p>
            {profile.bio ? (
              <p className="mt-2 max-w-prose break-words whitespace-pre-line">{profile.bio}</p>
            ) : null}
          </div>
          {profile.regions && profile.regions.length > 0 ? (
            <section aria-label={t('profile.regions')}>
              <ul className="flex flex-wrap gap-2">
                {profile.regions.map((region) => (
                  <li
                    key={region.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3 py-1 text-sm font-semibold"
                  >
                    <Icon name="pin" className="size-3.5 text-text-muted" />
                    {region.name}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <Actions profile={profile} />
          {profile.is_self ? (
            <p className="text-sm text-text-muted">{t('profile.selfNote')}</p>
          ) : null}
        </div>
      </header>
      <ThanksProfile userId={profile.user.id} isSelf={profile.is_self} />
      {profile.showcase !== null ? (
        <section
          aria-labelledby="profile-showcase"
          className={`${cardClass} flex flex-col gap-4 p-4 sm:p-6`}
        >
          <SectionTitle id="profile-showcase" icon="medal" tone="people">
            {t('profile.showcase')}
          </SectionTitle>
          <Showcase items={profile.showcase} />
        </section>
      ) : null}
      {profile.recent_trips !== null ? (
        <section
          aria-labelledby="profile-trips"
          className={`${cardClass} flex flex-col gap-4 p-4 sm:p-6`}
        >
          <SectionTitle id="profile-trips" icon="backpack" tone="tour">
            {t('profile.recentTrips')}
          </SectionTitle>
          {profile.recent_trips.length === 0 ? (
            <QuietNote icon="backpack">{t('profile.tripsEmpty')}</QuietNote>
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
  return (
    <CommunityShell>
      <Profile handle={handle} />
    </CommunityShell>
  );
}

function Profile({ handle }: { handle: string }) {
  const t = useTranslations('community-profile');
  const query = useQuery({
    queryKey: profileKey(handle),
    queryFn: ({ signal }) => fetchPublicProfile(handle, signal),
    retry: (count, error) => !(error instanceof ApiError && [401, 404].includes(error.status)) && count < 2,
  });
  if (query.isPending) {
    return (
      <div className={`${pageClass} max-w-3xl`}>
        <div className={`${cardClass} community-shimmer flex flex-col gap-4 pb-6`}>
          <Skeleton className="h-32 rounded-none sm:h-44" label={t('profile.loading')} />
          <Skeleton className="-mt-14 ml-5 size-28 rounded-full" />
          <Skeleton className="mx-5 h-7 w-1/2" />
          <Skeleton className="mx-5 h-4 w-1/3" />
        </div>
      </div>
    );
  }
  if (query.isError) {
    const status = query.error instanceof ApiError ? query.error.status : 0;
    if (status === 401) {
      return (
        <LoginCard
          title={t('profile.loginRequired')}
          action={t('profile.login')}
          next={`/community/u/${handle}`}
        />
      );
    }
    return (
      <div className={`${pageClass} max-w-2xl`}>
        {status === 404 ? (
          <EmptyState
            illustration="/illustrations/groups.svg"
            headingLevel={1}
            title={t('profile.notFound')}
          />
        ) : (
          <LoadError
            title={t('profile.loadError')}
            retry={t('profile.retry')}
            onRetry={() => void query.refetch()}
          />
        )}
      </div>
    );
  }
  return <Content profile={query.data} />;
}

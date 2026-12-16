'use client';

import { Button, Callout, Checkbox, Select, Skeleton, Switch } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import {
  blockedKey,
  FOLLOW_POLICIES,
  fetchBlocked,
  fetchMemberOptIn,
  fetchMyProfile,
  MAX_BIO,
  MAX_REGIONS,
  MAX_SHOWCASE,
  memberOptInKey,
  type MyProfile,
  type MyProfilePatch,
  myProfileKey,
  patchMyProfile,
  setMemberOptIn,
  type FollowPolicy,
  type ShowFlag,
} from '@/features/community/profile-api';
import { setBlocked } from '@/features/community/safety/client';
import { fetchMassifs } from '@/features/explore/api';
import { achievementsKey, fetchAchievements } from '@/features/peaks/api';
import { Link } from '@/i18n/navigation';

const FLAGS: { flag: ShowFlag; key: string }[] = [
  { flag: 'show_bio', key: 'bio' },
  { flag: 'show_regions', key: 'regions' },
  { flag: 'show_showcase', key: 'showcase' },
  { flag: 'show_recent_trips', key: 'recentTrips' },
  { flag: 'show_followers', key: 'followers' },
];

function toggle(list: string[], value: string, max: number): string[] {
  if (list.includes(value)) return list.filter((v) => v !== value);
  return list.length >= max ? list : [...list, value];
}

function ProfileForm({ profile }: { profile: MyProfile }) {
  const t = useTranslations('community-profile');
  const friends = useTranslations('community-friends');
  const names = useTranslations('achievements');
  const queryClient = useQueryClient();
  const [bio, setBio] = useState(profile.bio);
  const [regionIds, setRegionIds] = useState(profile.regions.map((r) => r.id));
  const [showcase, setShowcase] = useState(profile.showcase);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const massifs = useQuery({
    queryKey: ['community', 'massifs'],
    queryFn: ({ signal }) => fetchMassifs(signal),
  });
  const achievements = useQuery({ queryKey: achievementsKey, queryFn: ({ signal }) => fetchAchievements(signal) });
  const save = useMutation({
    mutationFn: (patch: MyProfilePatch) => patchMyProfile(patch),
    onSuccess: (data) => {
      setFailed(false);
      queryClient.setQueryData(myProfileKey, data);
    },
    onError: () => {
      setFailed(true);
      setSaved(false);
    },
  });
  const unlocked = (achievements.data?.items ?? []).filter((i) => i.unlocked_at !== null);

  return (
    <div className="flex flex-col gap-6">
      <p>
        <Link href={`/community/u/${encodeURIComponent(profile.handle)}`} className="underline">
          {t('settings.viewProfile', { handle: profile.handle })}
        </Link>
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-lg font-semibold">{t('settings.visibility')}</legend>
        <p className="text-text-muted">{t('settings.visibilityHint')}</p>
        {FLAGS.map(({ flag, key }) => (
          <Switch
            key={flag}
            label={t(`settings.flags.${key}`)}
            checked={profile.settings[flag]}
            disabled={save.isPending}
            onCheckedChange={(value) => save.mutate({ [flag]: value })}
          />
        ))}
        <Select
          label={t('settings.whoCanFollow')}
          value={profile.settings.who_can_follow}
          disabled={save.isPending}
          options={FOLLOW_POLICIES.map((value) => ({ value, label: t(`settings.follow.${value}`) }))}
          onValueChange={(value) => save.mutate({ who_can_follow: value as FollowPolicy })}
        />
        <Select
          label={friends('settings.whoCanFriend')}
          value={profile.settings.who_can_friend}
          disabled={save.isPending}
          options={FOLLOW_POLICIES.map((value) => ({ value, label: friends(`settings.friend.${value}`) }))}
          onValueChange={(value) => save.mutate({ who_can_friend: value as FollowPolicy })}
        />
      </fieldset>

      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          save.mutate(
            { bio, region_ids: regionIds, showcase },
            { onSuccess: () => setSaved(true) },
          );
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="community-bio" className="text-lg font-semibold">
            {t('settings.bio')}
          </label>
          <textarea
            id="community-bio"
            value={bio}
            maxLength={MAX_BIO}
            rows={3}
            onChange={(event) => setBio(event.target.value)}
            className="rounded-control border border-border-strong bg-surface p-3 text-base text-text"
          />
          <span className="text-sm text-text-muted">{t('settings.bioHint', { max: MAX_BIO })}</span>
        </div>

        <fieldset className="flex flex-col gap-1">
          <legend className="text-lg font-semibold">{t('settings.regions', { max: MAX_REGIONS })}</legend>
          {massifs.isPending ? <Skeleton className="h-11" label={t('settings.loading')} /> : null}
          {massifs.isError ? <Callout variant="critical" title={t('settings.regionsError')} /> : null}
          {massifs.isSuccess && massifs.data.items.length === 0 ? (
            <p className="text-text-muted">{t('settings.regionsNone')}</p>
          ) : null}
          <div className="grid gap-x-4 sm:grid-cols-2">
            {(massifs.data?.items ?? []).map((massif) => (
              <Checkbox
                key={massif.id}
                label={massif.name}
                checked={regionIds.includes(massif.id)}
                disabled={!regionIds.includes(massif.id) && regionIds.length >= MAX_REGIONS}
                onCheckedChange={() => setRegionIds(toggle(regionIds, massif.id, MAX_REGIONS))}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-1">
          <legend className="text-lg font-semibold">{t('settings.showcase', { max: MAX_SHOWCASE })}</legend>
          <p className="text-text-muted">{t('settings.showcaseHint')}</p>
          {achievements.isPending ? <Skeleton className="h-11" label={t('settings.loading')} /> : null}
          {achievements.isError ? <Callout variant="critical" title={t('settings.showcaseError')} /> : null}
          {achievements.isSuccess && unlocked.length === 0 ? (
            <p className="text-text-muted">{t('settings.showcaseNone')}</p>
          ) : null}
          <div className="grid gap-x-4 sm:grid-cols-2">
            {unlocked.map((item) => (
              <Checkbox
                key={item.id}
                label={names(`items.${item.id}.name`)}
                checked={showcase.includes(item.id)}
                disabled={!showcase.includes(item.id) && showcase.length >= MAX_SHOWCASE}
                onCheckedChange={() => setShowcase(toggle(showcase, item.id, MAX_SHOWCASE))}
              />
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t('settings.saving') : t('settings.save')}
          </Button>
          {saved ? <span role="status">{t('settings.saved')}</span> : null}
        </div>
      </form>
      {failed ? <Callout variant="critical" title={t('settings.saveError')} /> : null}
    </div>
  );
}

function BlockedUsers() {
  const t = useTranslations('community-profile');
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const blocked = useQuery({ queryKey: blockedKey, queryFn: ({ signal }) => fetchBlocked(signal) });
  const unblock = useMutation({
    mutationFn: (userId: string) => setBlocked(userId, false),
    onSuccess: () => {
      setFailed(false);
      void queryClient.invalidateQueries({ queryKey: blockedKey });
    },
    onError: () => setFailed(true),
  });
  return (
    <section aria-labelledby="community-blocked-heading" className="flex flex-col gap-2">
      <h3 id="community-blocked-heading" className="text-lg font-semibold">
        {t('settings.blocked.heading')}
      </h3>
      <p className="text-text-muted">{t('settings.blocked.hint')}</p>
      {blocked.isPending ? <Skeleton className="h-11" label={t('settings.loading')} /> : null}
      {blocked.isError ? <Callout variant="critical" title={t('settings.blocked.loadError')} /> : null}
      {blocked.isSuccess && blocked.data.items.length === 0 ? <p>{t('settings.blocked.none')}</p> : null}
      {blocked.isSuccess ? (
        <ul className="flex flex-col gap-1">
          {blocked.data.items.map((item) => (
            <li key={item.user.id} className="flex items-center justify-between gap-3">
              <span>{item.user.display_name}</span>
              <Button variant="secondary" disabled={unblock.isPending} onClick={() => unblock.mutate(item.user.id)}>
                {t('settings.blocked.unblock')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {failed ? <Callout variant="critical" title={t('settings.blocked.actionError')} /> : null}
    </section>
  );
}

/**
 * Settings of the community profile (#1337). The first switch is the opt-in to appear in the
 * community (and in the new members carousel of the landing page, #1177): off by default. The
 * rest of the profile is private until each part is turned on.
 */
export function CommunityProfileSettings() {
  const t = useTranslations('community-profile');
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const optIn = useQuery({ queryKey: memberOptInKey, queryFn: ({ signal }) => fetchMemberOptIn(signal) });
  const enabled = optIn.data?.enabled === true;
  const profile = useQuery({
    queryKey: myProfileKey,
    queryFn: ({ signal }) => fetchMyProfile(signal),
    enabled,
  });
  const change = useMutation({
    mutationFn: setMemberOptIn,
    onSuccess: (data) => {
      setFailed(false);
      queryClient.setQueryData(memberOptInKey, data);
      void queryClient.invalidateQueries({ queryKey: myProfileKey });
    },
    onError: () => setFailed(true),
  });
  return (
    <section aria-labelledby="community-profile-heading" className="flex max-w-xl flex-col gap-3">
      <h2 id="community-profile-heading" className="text-xl font-semibold">
        {t('settings.heading')}
      </h2>
      <p>{t('settings.explanation')}</p>
      {optIn.isPending ? <Skeleton className="h-11" label={t('settings.loading')} /> : null}
      {optIn.isError ? <Callout variant="critical" title={t('settings.loadError')} /> : null}
      {optIn.isSuccess ? (
        <Switch
          label={t('settings.optIn')}
          checked={optIn.data.enabled}
          disabled={change.isPending}
          onCheckedChange={(value) => change.mutate(value)}
        />
      ) : null}
      {failed ? <Callout variant="critical" title={t('settings.saveError')} /> : null}
      {enabled && profile.isPending ? <Skeleton className="h-40" label={t('settings.loading')} /> : null}
      {enabled && profile.isError ? <Callout variant="critical" title={t('settings.loadError')} /> : null}
      {enabled && profile.isSuccess ? (
        <ProfileForm key={profile.data.handle} profile={profile.data} />
      ) : null}
      {optIn.isSuccess ? <BlockedUsers /> : null}
    </section>
  );
}

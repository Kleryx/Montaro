'use client';

import { Checkbox } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import {
  fetchMyThanks,
  fetchThanksOfUser,
  setThanksOnProfile,
  thanksMineKey,
  thanksUserKey,
} from './api';
import { SectionTitle } from '../ui';

/**
 * The number of thanks received, on a profile. Others see it only when the person turned it on;
 * the person themselves sees it always and chooses whether to show it. Never a ranking.
 */
export function ThanksProfile({ userId, isSelf }: { userId: string; isSelf: boolean }) {
  const t = useTranslations('community-partners');
  const client = useQueryClient();
  const mine = useQuery({
    queryKey: thanksMineKey,
    queryFn: ({ signal }) => fetchMyThanks(signal),
    enabled: isSelf,
  });
  const other = useQuery({
    queryKey: thanksUserKey(userId),
    queryFn: ({ signal }) => fetchThanksOfUser(userId, signal),
    enabled: !isSelf,
  });
  const toggle = useMutation({
    mutationFn: (show: boolean) => setThanksOnProfile(show),
    onSuccess: (next) => client.setQueryData(thanksMineKey, next),
  });

  if (isSelf) {
    if (!mine.data) return null;
    return (
      <section
        aria-labelledby="profile-thanks"
        className="community-card flex flex-col gap-3 p-4 sm:p-6"
      >
        <SectionTitle id="profile-thanks" icon="heart" tone="people">
          {t('thanks.profileTitle')}
        </SectionTitle>
        <p>{t('thanks.received', { count: mine.data.received })}</p>
        <Checkbox
          label={t('thanks.show')}
          checked={mine.data.show_on_profile}
          disabled={toggle.isPending}
          onCheckedChange={(value) => toggle.mutate(value === true)}
        />
        {toggle.isError ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('thanks.saveFailed')}
          </p>
        ) : null}
      </section>
    );
  }
  if (other.data?.count == null) return null;
  return (
    <section
        aria-labelledby="profile-thanks"
        className="community-card flex flex-col gap-3 p-4 sm:p-6"
      >
      <SectionTitle id="profile-thanks" icon="heart" tone="people">
        {t('thanks.profileTitle')}
      </SectionTitle>
      <p>{t('thanks.received', { count: other.data.count })}</p>
    </section>
  );
}

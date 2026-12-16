'use client';

import { Skeleton } from '@montaro/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';

import { Link, useRouter } from '@/i18n/navigation';

import { CommunityGate } from '../CommunityPage';
import { ApiError } from '@/lib/api';
import { joinWithInvitation, previewInvitation } from './api';
import { RulesAtEntry } from './RulesAtEntry';
import { ClubError } from './shared';

function Body({ token }: { token: string }) {
  const t = useTranslations('community-clubs');
  const router = useRouter();
  const preview = useQuery({
    queryKey: ['community', 'club-invitation', token],
    queryFn: ({ signal }) => previewInvitation(token, signal),
    retry: false,
  });
  const join = useMutation({
    mutationFn: (accept: boolean) => joinWithInvitation(token, accept),
    onSuccess: (club) => router.push(`/community/clubs/${club.id}`),
  });
  if (preview.isPending) return <Skeleton className="h-32" label={t('loading')} />;
  if (preview.isError) {
    const expired = preview.error instanceof ApiError && preview.error.code === 'invite_expired';
    return (
      <div className="flex flex-col items-start gap-3">
        <ClubError error={preview.error} title={expired ? t('invite.expired') : t('invite.invalid')} />
        <Link href="/community/clubs" className="font-semibold text-brand underline">
          {t('back')}
        </Link>
      </div>
    );
  }
  const club = preview.data;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t('invite.title', { name: club.name })}</h1>
      {club.description ? <p className="whitespace-pre-line">{club.description}</p> : null}
      {club.my_role ? (
        <Link href={`/community/clubs/${club.id}`} className="font-semibold text-brand underline">
          {t('invite.alreadyIn')}
        </Link>
      ) : (
        <RulesAtEntry club={club} pending={join.isPending} error={join.error} onJoin={(accept) => join.mutate(accept)} />
      )}
    </div>
  );
}

/** `/community/clubs/join?token=…`: the page an invitation link opens. */
export function JoinInvitation() {
  const t = useTranslations('community-clubs');
  const token = useSearchParams().get('token');
  return (
    <CommunityGate next={`/community/clubs/join${token ? `?token=${encodeURIComponent(token)}` : ''}`}>
      {() => (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6">
          {token ? <Body token={token} /> : <p>{t('invite.invalid')}</p>}
        </div>
      )}
    </CommunityGate>
  );
}

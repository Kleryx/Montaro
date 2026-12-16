'use client';

import { Badge, Button, Callout, Dialog, EmptyState, Input, Select, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';

import { CommunityGate } from '../CommunityPage';
import {
  type Club,
  CLUB_TYPES,
  type ClubFilters,
  clubsKey,
  fetchClubs,
  INTERESTS,
} from './api';
import { ClubForm } from './ClubForm';
import { ClubError, MoreButton } from './shared';

export function ClubCard({ club }: { club: Club }) {
  const t = useTranslations('community-clubs');
  return (
    <li>
      <Link
        href={`/community/clubs/${encodeURIComponent(club.id)}`}
        className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 hover:bg-surface-muted"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-semibold">{club.name}</span>
          <Badge tone={club.club_type === 'private' ? 'warning' : 'neutral'}>
            {t(`types.${club.club_type}`)}
          </Badge>
          {club.my_role ? <Badge tone="brand">{t(`roles.${club.my_role}`)}</Badge> : null}
        </span>
        <span className="text-sm text-text-muted">
          {[
            club.county ? (club.county.name ?? t('unknown')) : null,
            club.interest ? t(`interests.${club.interest}`) : null,
            t('memberCount', { count: club.member_count }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {club.description ? <span className="line-clamp-2">{club.description}</span> : null}
      </Link>
    </li>
  );
}

function ClubList({ filters, empty }: { filters: ClubFilters; empty: { title: string; text: string } }) {
  const t = useTranslations('community-clubs');
  const query = useInfiniteQuery({
    queryKey: [...clubsKey, filters],
    queryFn: ({ pageParam, signal }) => fetchClubs(filters, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  if (query.isPending) return <Skeleton className="h-32" label={t('loading')} />;
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={query.error} title={t('loadFailed')} />
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) return <EmptyState title={empty.title} description={empty.text} />;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {items.map((club) => (
          <ClubCard key={club.id} club={club} />
        ))}
      </ul>
      <MoreButton
        hasNext={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onMore={() => void query.fetchNextPage()}
      />
    </div>
  );
}

/** `/community/clubs`: the clubs of the person, and the public clubs to discover. */
export function ClubsPage() {
  const t = useTranslations('community-clubs');
  const router = useRouter();
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState<'' | (typeof CLUB_TYPES)[number]>('');
  const [interest, setInterest] = useState<'' | (typeof INTERESTS)[number]>('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const discover: ClubFilters = { q, club_type: type, interest, county_id: null, mine: false };
  const mine: ClubFilters = { q: '', club_type: '', interest: '', county_id: null, mine: true };

  return (
    <CommunityGate next="/community/clubs">
      {() => (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold">{t('title')}</h1>
            <Button onClick={() => setCreating(true)}>{t('new')}</Button>
          </div>
          <p className="text-sm text-text-muted">{t('intro')}</p>

          <section aria-labelledby="mine-title" className="flex flex-col gap-3">
            <h2 id="mine-title" className="text-lg font-semibold">
              {t('mine')}
            </h2>
            <ClubList filters={mine} empty={{ title: t('empty.mine.title'), text: t('empty.mine.text') }} />
          </section>

          <section aria-labelledby="discover-title" className="flex flex-col gap-3">
            <h2 id="discover-title" className="text-lg font-semibold">
              {t('discover')}
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label={t('filters.search')}
                type="search"
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
              <Select
                label={t('filters.type')}
                value={type}
                onValueChange={(value) => setType(value as typeof type)}
                options={[
                  { value: '', label: t('filters.any') },
                  ...CLUB_TYPES.filter((value) => value !== 'private').map((value) => ({
                    value,
                    label: t(`types.${value}`),
                  })),
                ]}
              />
              <Select
                label={t('filters.interest')}
                value={interest}
                onValueChange={(value) => setInterest(value as typeof interest)}
                options={[
                  { value: '', label: t('filters.any') },
                  ...INTERESTS.map((value) => ({ value, label: t(`interests.${value}`) })),
                ]}
              />
            </div>
            <ClubList
              filters={discover}
              empty={{ title: t('empty.discover.title'), text: t('empty.discover.text') }}
            />
          </section>

          <Callout variant="info" title={t('private.title')}>
            {t('private.text')}
          </Callout>

          <Dialog
            open={creating}
            onOpenChange={setCreating}
            title={t('form.title')}
            description={t('form.intro')}
            closeLabel={t('close')}
          >
            <ClubForm
              onCreated={(club) => {
                setCreating(false);
                void client.invalidateQueries({ queryKey: clubsKey });
                router.push(`/community/clubs/${club.id}`);
              }}
            />
          </Dialog>
        </div>
      )}
    </CommunityGate>
  );
}

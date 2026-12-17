'use client';

import { Callout, Dialog } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { communityKey } from './client';
import { CommunityShell, MenuOptions } from './CommunityShell';
import { Composer } from './Composer';
import { type County, CountyPicker, readCounty, saveCounty } from './CountyPicker';
import { type ToursFilter, ToursControls, ToursPanel } from './partners/ToursPanel';
import { PostCardSkeleton } from './PostCardSkeleton';
import { PostFeed } from './PostFeed';
import type { FeedScope, Post } from './schemas';
import {
  Button,
  Icon,
  type IconName,
  LoadError,
  LoginCard,
  PageHeader,
  pageClass,
  QuietNote,
} from './ui';

/** Signed-out visitors cannot read the community (every endpoint needs an account): say it and offer log-in. */
export function CommunityLogin({ next }: { next: string }) {
  const t = useTranslations('community');
  return <LoginCard title={t('login.required')} action={t('login.action')} next={next} />;
}

/** Wraps a page that needs a signed-in user; shows loading, the error or the log-in offer. */
export function CommunityGate({
  next,
  children,
}: {
  next: string;
  children: (userId: string) => ReactNode;
}) {
  const t = useTranslations('community');
  const { user, status, error } = useSession();
  if (status === 'loading') {
    return (
      <div className={`${pageClass} max-w-2xl`}>
        <PostCardSkeleton label={t('feed.loading')} />
      </div>
    );
  }
  if (status === 'anonymous') {
    return error ? (
      <div className={`${pageClass} max-w-2xl`}>
        <LoadError title={t('login.error')} />
      </div>
    ) : (
      <CommunityLogin next={next} />
    );
  }
  return <>{user ? children(user.id) : null}</>;
}

type Scope = FeedScope | 'tours';
const SCOPES: Scope[] = ['following', 'for_you', 'nearby', 'tours'];
const SCOPE_ICONS: Record<Scope, IconName> = {
  following: 'people',
  for_you: 'compass',
  nearby: 'pin',
  tours: 'backpack',
};

/** `/community`: the three feeds, the tours with partners and the "Post" form. */
export function CommunityPage() {
  const { user, status } = useSession();
  if (user && status !== 'loading') return <Feeds />;
  return (
    <CommunityShell>
      <CommunityGate next="/community">{() => null}</CommunityGate>
    </CommunityShell>
  );
}

function Feeds() {
  const t = useTranslations('community');
  const client = useQueryClient();
  const params = useSearchParams();
  const [scope, setScope] = useState<Scope>(params.get('tab') === 'tours' ? 'tours' : 'for_you');
  const [county, setCounty] = useState<County | null>(null);
  const [tours, setTours] = useState<ToursFilter>({ list: 'open', level: null });
  const [announcing, setAnnouncing] = useState(false);
  const [composing, setComposing] = useState(false);
  const [posted, setPosted] = useState<Post | null>(null);

  // Read after the first paint: the server cannot know what the browser saved.
  useEffect(() => setCounty(readCounty()), []);

  function pickCounty(next: County | null) {
    setCounty(next);
    saveCounty(next);
  }

  function onPosted(post: Post) {
    setComposing(false);
    setPosted(post);
    void client.invalidateQueries({ queryKey: communityKey });
  }

  // Photos of someone new are looked at before others see them; the author is told, not left guessing.
  const waiting = posted?.photos.some((photo) => photo.status !== 'visible') ?? false;

  return (
    <CommunityShell
      header={<PageHeader hero title={t('title')} intro={t('intro')} />}
      controls={
        <>
          <Button icon={<Icon name="plus" />} className="w-full" onClick={() => setComposing(true)}>
            {t('composer.open')}
          </Button>
          <MenuOptions
            label={t('tabs.label')}
            value={scope}
            onChange={setScope}
            options={SCOPES.map((value) => ({
              value,
              label: t(`tabs.${value}`),
              icon: SCOPE_ICONS[value],
            }))}
          />
          {scope === 'nearby' ? <CountyPicker county={county} onChange={pickCounty} /> : null}
          {scope === 'tours' ? (
            <ToursControls value={tours} onChange={setTours} onCreate={() => setAnnouncing(true)} />
          ) : null}
        </>
      }
    >
      <div className={pageClass}>
        {posted ? (
          <div className="community-rise" role="status">
            <Callout variant="success" title={t('composer.posted')}>
              {waiting ? t('composer.photosWaiting') : null}{' '}
              <Link
                href={`/community/posts/${encodeURIComponent(posted.id)}`}
                className="inline-flex items-center gap-1 font-semibold text-brand underline"
              >
                <Icon name="eye" className="size-4" />
                {t('composer.viewPost')}
              </Link>
            </Callout>
          </div>
        ) : null}

        <section key={scope} aria-label={t(`tabs.${scope}`)} className="community-rise">
          {scope === 'tours' ? (
            <ToursPanel
              initialTourId={params.get('tour')}
              filter={tours}
              creating={announcing}
              onCreatingChange={setAnnouncing}
            />
          ) : scope === 'nearby' && !county ? (
            <QuietNote icon="pin">{t('nearby.pick')}</QuietNote>
          ) : (
            <PostFeed
              scope={scope}
              countyId={scope === 'nearby' ? (county?.id ?? null) : null}
              empty={{ title: t(`empty.${scope}.title`), description: t(`empty.${scope}.text`) }}
            />
          )}
        </section>

        <Dialog
          open={composing}
          onOpenChange={setComposing}
          title={t('composer.title')}
          closeLabel={t('composer.close')}
          size="lg"
        >
          <Composer onPosted={onPosted} />
        </Dialog>
      </div>
    </CommunityShell>
  );
}

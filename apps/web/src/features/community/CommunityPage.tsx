'use client';

import { Callout, Dialog } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { communityKey } from './client';
import { CommunityShell } from './CommunityShell';
import { Composer } from './Composer';
import { type County, CountyPicker, readCounty, saveCounty } from './CountyPicker';
import { ToursPanel } from './partners/ToursPanel';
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
  Tabs,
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

function FeedTabs() {
  const t = useTranslations('community');
  const params = useSearchParams();
  const [scope, setScope] = useState<Scope>(params.get('tab') === 'tours' ? 'tours' : 'for_you');
  const [county, setCounty] = useState<County | null>(null);

  // Read after the first paint: the server cannot know what the browser saved.
  useEffect(() => setCounty(readCounty()), []);

  function pickCounty(next: County | null) {
    setCounty(next);
    saveCounty(next);
  }

  return (
    <Tabs
      label={t('tabs.label')}
      value={scope}
      onValueChange={(value) => setScope(value as Scope)}
      items={SCOPES.map((value) => ({
        value,
        label: t(`tabs.${value}`),
        icon: <Icon name={SCOPE_ICONS[value]} className="size-[18px]" />,
        content: (
          <div className="community-rise">
            {value === 'tours' ? (
              <ToursPanel initialTourId={params.get('tour')} />
            ) : value === 'nearby' ? (
              <div className="flex flex-col gap-4">
                <CountyPicker county={county} onChange={pickCounty} />
                {county ? (
                  <PostFeed
                    scope="nearby"
                    countyId={county.id}
                    empty={{ title: t('empty.nearby.title'), description: t('empty.nearby.text') }}
                  />
                ) : null}
              </div>
            ) : (
              <PostFeed
                scope={value}
                countyId={null}
                empty={{ title: t(`empty.${value}.title`), description: t(`empty.${value}.text`) }}
              />
            )}
          </div>
        ),
      }))}
    />
  );
}

/** `/community`: the three feeds and the "Post" form. */
export function CommunityPage() {
  return (
    <CommunityShell>
      <Feeds />
    </CommunityShell>
  );
}

function Feeds() {
  const t = useTranslations('community');
  const client = useQueryClient();
  const [composing, setComposing] = useState(false);
  const [posted, setPosted] = useState<Post | null>(null);

  function onPosted(post: Post) {
    setComposing(false);
    setPosted(post);
    void client.invalidateQueries({ queryKey: communityKey });
  }

  // Photos of someone new are looked at before others see them; the author is told, not left guessing.
  const waiting = posted?.photos.some((photo) => photo.status !== 'visible') ?? false;

  return (
    <CommunityGate next="/community">
      {() => (
        <div className={`${pageClass} max-w-2xl`}>
          <PageHeader
            hero
            title={t('title')}
            intro={t('intro')}
            action={
              <Button size="lg" icon={<Icon name="plus" />} onClick={() => setComposing(true)}>
                {t('composer.open')}
              </Button>
            }
          />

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

          <FeedTabs />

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
      )}
    </CommunityGate>
  );
}

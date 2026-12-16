'use client';

import { buttonVariants, Button, Callout, Dialog, Skeleton, Tabs } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { communityKey } from './client';
import { Composer } from './Composer';
import { type County, CountyPicker, readCounty, saveCounty } from './CountyPicker';
import { ToursPanel } from './partners/ToursPanel';
import { PostFeed } from './PostFeed';
import type { FeedScope, Post } from './schemas';

/** Signed-out visitors cannot read the community (every endpoint needs an account): say it and offer log-in. */
export function CommunityLogin({ next }: { next: string }) {
  const t = useTranslations('community');
  return (
    <div className="flex flex-col items-start gap-4 px-4 py-6">
      <p>{t('login.required')}</p>
      <Link
        href={`/login?next=${encodeURIComponent(next)}`}
        className={buttonVariants({ variant: 'primary' })}
      >
        {t('login.action')}
      </Link>
    </div>
  );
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
  if (status === 'loading') return <Skeleton className="m-4 h-40" label={t('feed.loading')} />;
  if (status === 'anonymous') {
    return error ? (
      <div className="p-4">
        <Callout variant="critical" title={t('login.error')} />
      </div>
    ) : (
      <CommunityLogin next={next} />
    );
  }
  return <>{user ? children(user.id) : null}</>;
}

type Scope = FeedScope | 'tours';
const SCOPES: Scope[] = ['following', 'for_you', 'nearby', 'tours'];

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
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-0 py-4 sm:px-4 sm:py-6">
          <header className="community-rise flex flex-col gap-2 border-b border-border px-4 pb-4 sm:rounded-card sm:border sm:bg-surface sm:p-5 sm:shadow-card">
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
              <Button
                size="lg"
                className="shadow-card hover:shadow-raised"
                icon={
                  <svg
                    viewBox="0 0 24 24"
                    className="size-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                  >
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                }
                onClick={() => setComposing(true)}
              >
                {t('composer.open')}
              </Button>
            </div>
            <p className="text-sm text-text-muted">{t('intro')}</p>
          </header>

          {posted ? (
            <div className="community-rise px-4 sm:px-0" role="status">
              <Callout variant="success" title={t('composer.posted')}>
                {waiting ? t('composer.photosWaiting') : null}{' '}
                <Link
                  href={`/community/posts/${encodeURIComponent(posted.id)}`}
                  className="font-semibold text-brand underline"
                >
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

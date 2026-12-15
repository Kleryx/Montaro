import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { Link } from '@/i18n/navigation';

import { AppSection } from './AppSection';
import { GetAppButton } from './GetAppButton';
import { HeroCarousel } from './HeroCarousel';
import { HeroRoute } from './HeroRoute';
import { HeroTitle } from './HeroTitle';
import { LandingSearch } from './LandingSearch';
import { LegacyMapHash } from './LegacyMapHash';
import { MembersCarousel } from './MembersCarousel';
import type { LandingData } from './load';
import { NearMeButton } from './NearMeButton';
import { NearTrailsProvider } from './NearTrails';
import { QuickFilter } from './QuickFilter';
import { Reveal } from './Reveal';
import { TrailRow } from './TrailRow';

/** The features shown in short under the quick filter (#1177), each linking to its page. */
const ICONS_ALL = [
  {
    key: 'explore',
    href: '/explore',
    icon: (
      <>
        <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z" />
        <path d="M9 4v13.5M15 6.5V20" />
      </>
    ),
  },
  {
    key: 'ai',
    href: '/search/ai',
    icon: (
      <>
        <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
        <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
      </>
    ),
  },
  {
    key: 'plan',
    href: '/plan',
    icon: (
      <>
        <circle cx="6" cy="18" r="2.5" />
        <circle cx="18" cy="6" r="2.5" />
        <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
      </>
    ),
  },
  {
    key: 'alerts',
    href: '/safety/alerts',
    icon: (
      <>
        <path d="M12 3 2 20h20z" />
        <path d="M12 10v4.5M12 17.5h.01" />
      </>
    ),
  },
  {
    key: 'saved',
    href: '/saved',
    icon: (
      <>
        <path d="M6 3h12v18l-6-4-6 4z" />
      </>
    ),
  },
  {
    key: 'gear',
    href: '/gear',
    icon: (
      <>
        <path d="M8 7V5a4 4 0 0 1 8 0v2" />
        <rect x="4" y="7" width="16" height="14" rx="3" />
        <path d="M9 12h6" />
      </>
    ),
  },
] as const;

const SHORTCUT =
  'mt-press group inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#F4F5F4] px-4 text-sm font-medium text-chrome shadow-sm hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70 md:h-12 md:px-5 md:text-base';

const ICON = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

/**
 * The page the app opens on (#656, #660), after the layout of the big outdoor apps: a full-width
 * hero with changing photos, a pill search and three shortcuts; a row of real trails with arrows;
 * the three features beside screenshots of Muntaro; and discovery tabs. Everything comes from the
 * Muntaro API; nothing is invented or called safe.
 */
export async function LandingPage({ data }: { data: Promise<LandingData> }) {
  const t = await getTranslations('landing');

  return (
    <NearTrailsProvider>
      <div className="flex flex-col gap-16 pb-6">
        <LegacyMapHash />

        <HeroCarousel
          background={
            <Suspense fallback={null}>
              <HeroBackground data={data} />
            </Suspense>
          }
        >
          <div className="flex w-full max-w-5xl flex-col items-center gap-6 md:gap-8">
            <HeroTitle />
            <div className="w-full max-w-[600px]">
              <LandingSearch />
            </div>
            <nav aria-label={t('hero.shortcuts')} className="flex flex-wrap justify-center gap-3">
              <Link href="/plan" className={SHORTCUT}>
                <svg
                  {...ICON}
                  width={19}
                  height={19}
                  strokeWidth={1.85}
                  className="mt-sc mt-sc-plan"
                >
                  <path
                    className="mt-sc-route"
                    pathLength={1}
                    d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5"
                  />
                  <circle className="mt-sc-dot" cx="6" cy="18" r="2" />
                  <circle className="mt-sc-dot mt-sc-dot-end" cx="18" cy="6" r="2" />
                </svg>
                {t('hero.plan')}
              </Link>
              <Link href="/explore" className={SHORTCUT}>
                <svg
                  {...ICON}
                  width={19}
                  height={19}
                  strokeWidth={1.85}
                  className="mt-sc mt-sc-map"
                >
                  <path className="mt-sc-fold" d="M9 3l6 3v15l-6-3z" />
                  <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
                  <path d="M9 3v15M15 6v15" />
                </svg>
                {t('hero.explore')}
              </Link>
              <NearMeButton
                className={SHORTCUT}
                icon={
                  <svg
                    {...ICON}
                    width={19}
                    height={19}
                    strokeWidth={1.85}
                    className="mt-sc mt-sc-pin"
                  >
                    <ellipse
                      className="mt-sc-shadow"
                      cx="12"
                      cy="21.5"
                      rx="3"
                      ry="0.8"
                      fill="currentColor"
                      stroke="none"
                    />
                    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                    <circle className="mt-sc-dot" cx="12" cy="9.5" r="2.5" />
                  </svg>
                }
              />
              <GetAppButton className={SHORTCUT} />
            </nav>
          </div>
        </HeroCarousel>

        <Suspense fallback={<QuickFilter massifs={[]} />}>
          <QuickFilterSection data={data} />
        </Suspense>

        {/* The most popular trails come from the API; the rest of the page does not wait for them. */}
        <Suspense
          fallback={<div aria-hidden="true" className="h-[22rem] rounded-xl bg-surface-muted/60" />}
        >
          <TrailSections data={data} />
        </Suspense>

        <Reveal as="section" labelledBy="landing-features-title" className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2 id="landing-features-title" className="text-3xl font-bold tracking-[-0.02em]">
              {t('briefFeatures.title')}
            </h2>
            <p className="text-text-muted">{t('briefFeatures.lead')}</p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ICONS_ALL.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="mt-lift mt-press flex h-full gap-4 rounded-xl border border-border bg-surface p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <svg {...ICON} width={28} height={28} className="mt-1 shrink-0 text-brand">
                    {item.icon}
                  </svg>
                  <span className="flex flex-col gap-1">
                    <span className="text-lg font-semibold">{t(`all.items.${item.key}.title`)}</span>
                    <span className="text-sm text-text-muted">{t(`all.items.${item.key}.body`)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal>
          <AppSection />
        </Reveal>

        <Suspense fallback={null}>
          <MembersSection data={data} />
        </Suspense>

        <p className="max-w-3xl text-sm text-text-muted">{t('note')}</p>
      </div>
    </NearTrailsProvider>
  );
}

async function HeroBackground({ data }: { data: Promise<LandingData> }) {
  const { route } = await data;
  return route ? <HeroRoute points={route} /> : null;
}

/** The quick filter (#1036); the massifs to choose from are the ones with trails in the database. */
async function QuickFilterSection({ data }: { data: Promise<LandingData> }) {
  const { links } = await data;
  return <QuickFilter massifs={links.massifs.map(({ id, name }) => ({ id, name }))} />;
}

async function TrailSections({ data }: { data: Promise<LandingData> }) {
  const { trails } = await data;
  return <TrailRow initial={trails} />;
}

/** New members who chose to be listed; the whole block is left out when there are none. */
async function MembersSection({ data }: { data: Promise<LandingData> }) {
  const { members } = await data;
  if (members.length === 0) return null;
  return (
    <Reveal>
      <MembersCarousel members={members} />
    </Reveal>
  );
}

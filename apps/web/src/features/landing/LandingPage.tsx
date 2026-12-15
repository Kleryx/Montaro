import { getFormatter, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { Link } from '@/i18n/navigation';

import { AppSection } from './AppSection';
import { HillsDivider } from './MountainRidge';
import { type DiscoverTab, DiscoverTabs } from './DiscoverTabs';
import { GetAppButton } from './GetAppButton';
import { HeroCarousel } from './HeroCarousel';
import { HeroRoute } from './HeroRoute';
import { HeroTitle } from './HeroTitle';
import { LandingSearch } from './LandingSearch';
import { LegacyMapHash } from './LegacyMapHash';
import type { LandingData } from './load';
import { NearMeButton } from './NearMeButton';
import { NearTrailsProvider } from './NearTrails';
import { QuickFilter } from './QuickFilter';
import { Reveal } from './Reveal';
import { SCREENSHOTS } from './photos';
import { TrailCarousel } from './TrailCarousel';
import { type JourneyItem, type JourneyStop, TrailJourney } from './TrailJourney';
import { TrailRow } from './TrailRow';

/** Icons of everything Montaro does on the web, by feature. */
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
    key: 'compare',
    href: '/compare',
    icon: (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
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
    key: 'activities',
    href: '/activities/dashboard',
    icon: (
      <>
        <path d="M3 12h4l3-8 4 16 3-8h4" />
      </>
    ),
  },
  {
    key: 'peaks',
    href: '/activities/peaks',
    icon: (
      <>
        <path d="m3 20 6.5-11 4 6.5L16 12l5 8z" />
        <path d="M9.5 9V4l3 1.2-3 1.2" />
      </>
    ),
  },
  {
    key: 'tripPlans',
    href: '/safety/trip-plans',
    icon: (
      <>
        <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
        <path d="M9.5 10.5l2 2 3.5-4" />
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
  {
    key: 'learn',
    href: '/learn',
    icon: (
      <>
        <path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z" />
        <path d="M12 6v13.5" />
      </>
    ),
  },
] as const;

/** The AI functions that exist in Montaro (#698). */
const AI_FUNCTIONS = [
  {
    key: 'search',
    href: '/search/ai',
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5M8.5 11h5M11 8.5v5" />
      </>
    ),
  },
  {
    key: 'ask',
    href: '/explore',
    icon: (
      <>
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
        <path d="M9.6 9.5a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1 .9-1 1.6M12 16.5h.01" />
      </>
    ),
  },
  {
    key: 'translate',
    href: '/explore',
    icon: (
      <>
        <path d="M4 5h9M8.5 3v2M6 5c.5 3 2.5 6 5.5 7.5M12 5c-.7 3-3 6-7 8" />
        <path d="m13 20 4-9 4 9M14.5 17h5" />
      </>
    ),
  },
] as const;

const TIME_ICON = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>
);
const OFFLINE_ICON = (
  <>
    <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
    <path d="M5 20h14" />
  </>
);

const SHORTCUT =
  'mt-press group inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#F4F5F4] px-4 text-sm font-medium text-[#161F13] shadow-sm hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70 md:h-12 md:px-5 md:text-base';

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
 * the three features beside screenshots of Montaro; and discovery tabs. Everything comes from the
 * Montaro API; nothing is invented or called safe.
 */
export async function LandingPage({ data }: { data: Promise<LandingData> }) {
  const t = await getTranslations('landing');

  const all = Object.fromEntries(ICONS_ALL.map((item) => [item.key, item]));
  const ai = Object.fromEntries(AI_FUNCTIONS.map((item) => [item.key, item]));
  const feature = (key: string): JourneyItem => ({
    key,
    href: all[key]!.href,
    icon: all[key]!.icon,
    title: t(`all.items.${key}.title`),
    body: t(`all.items.${key}.body`),
  });
  const aiItem = (key: string): JourneyItem => ({
    key: `ai-${key}`,
    href: ai[key]!.href,
    icon: ai[key]!.icon,
    title: t(`ai.${key}.title`),
    body: t(`ai.${key}.body`),
  });
  const shot = (key: keyof typeof SCREENSHOTS, alt: string) => ({ ...SCREENSHOTS[key], alt });
  const stop = (
    key: string,
    poi: JourneyStop['poi'],
    items: JourneyItem[],
    extra?: Partial<JourneyStop>,
  ): JourneyStop => ({
    key,
    poi,
    label: t(`journey.stops.${key}.label`),
    title: t(`journey.stops.${key}.title`),
    body: t(`journey.stops.${key}.body`),
    items,
    ...extra,
  });
  const stops: JourneyStop[] = [
    stop('choose', 'signpost', [aiItem('search'), feature('explore'), feature('compare')], {
      shot: shot('offline', t('features.offline.alt')),
    }),
    stop('plan', 'hut', [feature('plan'), feature('gear')], {
      shot: shot('planner', t('features.planner.alt')),
    }),
    stop(
      'trail',
      'spring',
      [
        {
          key: 'times',
          href: '/explore',
          icon: TIME_ICON,
          title: t('journey.times.title'),
          body: t('journey.times.body'),
        },
        {
          key: 'offline',
          href: '/explore',
          icon: OFFLINE_ICON,
          title: t('journey.offline.title'),
          body: t('journey.offline.body'),
        },
        aiItem('ask'),
        aiItem('translate'),
      ],
      { shot: shot('times', t('features.times.alt')) },
    ),
    stop('safety', 'shelter', [feature('tripPlans'), feature('alerts'), feature('learn')]),
    stop('home', 'viewpoint', [feature('activities'), feature('peaks'), feature('saved')]),
  ];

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

        {/* The trails come from the API; the rest of the page does not wait for them. */}
        <Suspense
          fallback={<div aria-hidden="true" className="h-[22rem] rounded-xl bg-surface-muted/60" />}
        >
          <TrailSections data={data} />
        </Suspense>

        <TrailJourney
          title={t('journey.title')}
          lead={t('journey.lead')}
          summit={t('journey.summit')}
          stops={stops}
        />

        <Suspense fallback={null}>
          <DiscoverSection data={data} />
        </Suspense>

        <Reveal>
          <AppSection />
        </Reveal>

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
  const { trails, longest } = await data;
  return (
    <>
      <TrailRow initial={trails} />
      {longest.length > 0 ? (
        <Reveal>
          <TrailCarousel trails={longest} />
        </Reveal>
      ) : null}
    </>
  );
}

async function DiscoverSection({ data }: { data: Promise<LandingData> }) {
  const t = await getTranslations('landing');
  const format = await getFormatter();
  const { links } = await data;
  const tabs: DiscoverTab[] = [
    {
      key: 'massifs' as const,
      links: links.massifs.map((area) => ({
        key: area.id,
        href: { pathname: '/explore' as const, query: { area_id: area.id } },
        label: t('discover.massifCount', {
          name: area.name,
          count: area.trailCount,
          countText: format.number(area.trailCount),
        }),
      })),
    },
    {
      key: 'parks' as const,
      links: links.parks.map((area) => ({
        key: area.id,
        href: { pathname: '/explore' as const, query: { area_id: area.id } },
        label: area.name,
      })),
    },
    {
      key: 'trails' as const,
      links: links.trails.map((trail) => ({
        key: trail.id,
        href: `/trails/${encodeURIComponent(trail.slug)}`,
        label: trail.name.trim() || t('card.untitled'),
      })),
    },
  ].filter((tab) => tab.links.length > 0);
  if (tabs.length === 0) return null;
  return (
    <Reveal as="section" labelledBy="landing-discover" className="flex flex-col gap-6">
      <HillsDivider className="mb-4" />
      <h2 id="landing-discover" className="text-3xl font-bold tracking-[-0.025em]">
        {t('discover.title')}
      </h2>
      <DiscoverTabs tabs={tabs} />
    </Reveal>
  );
}

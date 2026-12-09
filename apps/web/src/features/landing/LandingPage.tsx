import { getFormatter, getTranslations } from 'next-intl/server';

import { SearchBox } from '@/features/search/SearchBox';
import { Link } from '@/i18n/navigation';

import { AppSection } from './AppSection';
import { type DiscoverTab, DiscoverTabs } from './DiscoverTabs';
import { GetAppButton } from './GetAppButton';
import { HeroCarousel } from './HeroCarousel';
import { HeroTitle } from './HeroTitle';
import { LegacyMapHash } from './LegacyMapHash';
import type { LandingData } from './load';
import { NearMeButton } from './NearMeButton';
import { NearTrailsProvider } from './NearTrails';
import { Reveal } from './Reveal';
import { SCREENSHOTS } from './photos';
import { TrailCarousel } from './TrailCarousel';
import { TrailRow } from './TrailRow';

/** The marking colours (`MARKING_FILL` in @montaro/ui): the accents of the page (#653). */
const RED = '#D7263D';
const BLUE = '#1E5BB8';
const YELLOW = '#E8B400';

/** The three features, each with a real screenshot of Montaro (#660). */
const FEATURES = [
  { key: 'planner', href: '/plan', color: RED, shot: SCREENSHOTS.planner },
  { key: 'times', href: '/explore', color: BLUE, shot: SCREENSHOTS.times },
  { key: 'offline', href: '/explore', color: YELLOW, shot: SCREENSHOTS.offline },
] as const;

const SHORTCUT =
  'mt-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/50 bg-white/15 px-5 text-base font-semibold text-white backdrop-blur-sm hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70';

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
export async function LandingPage({ data }: { data: LandingData }) {
  const t = await getTranslations('landing');
  const format = await getFormatter();
  const { trails, links, longest } = data;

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

  return (
    <NearTrailsProvider>
      <div className="flex flex-col gap-16 pb-6">
        <LegacyMapHash />

        <HeroCarousel>
          <div className="flex w-full max-w-3xl flex-col items-center gap-6">
            <HeroTitle />
            <p className="max-w-xl text-lg text-white/90">{t('hero.lead')}</p>
            <div className="relative w-full max-w-[640px] text-left text-text [&_input]:h-14 [&_input]:rounded-full [&_input]:border-0 [&_input]:bg-white [&_input]:pr-6 [&_input]:pl-13 [&_input]:text-base md:[&_input]:text-lg [&_input]:text-[#17251E] [&_input]:shadow-[0_6px_24px_rgba(10,18,14,0.28)] [&_input]:placeholder:text-[#5B6B62]">
              <svg
                {...ICON}
                width={22}
                height={22}
                className="pointer-events-none absolute top-[17px] left-5 z-10 text-[#17251E]"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <SearchBox />
            </div>
            <nav aria-label={t('hero.shortcuts')} className="flex flex-wrap justify-center gap-2">
              <Link href="/plan" className={SHORTCUT}>
                <svg {...ICON}>
                  <circle cx="6" cy="18" r="2" />
                  <circle cx="18" cy="6" r="2" />
                  <path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5" />
                </svg>
                {t('hero.plan')}
              </Link>
              <Link href="/explore" className={SHORTCUT}>
                <svg {...ICON}>
                  <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
                  <path d="M9 3v15M15 6v15" />
                </svg>
                {t('hero.explore')}
              </Link>
              <NearMeButton
                className={SHORTCUT}
                icon={
                  <svg {...ICON}>
                    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                    <circle cx="12" cy="9.5" r="2.5" />
                  </svg>
                }
              />
              <GetAppButton className={SHORTCUT} />
            </nav>
          </div>
        </HeroCarousel>

        <TrailRow initial={trails} />

        {longest.length > 0 ? (
          <Reveal>
            <TrailCarousel trails={longest} />
          </Reveal>
        ) : null}

        <Reveal as="section" labelledBy="landing-features" className="flex flex-col gap-10">
          <h2 id="landing-features" className="text-3xl font-bold tracking-[-0.02em]">
            {t('features.title')}
          </h2>
          <ul className="flex flex-col gap-12 md:gap-16">
            {FEATURES.map((feature, index) => (
              <Reveal
                as="li"
                key={feature.key}
                className="grid items-center gap-6 md:grid-cols-2 md:gap-12"
              >
                <div
                  className={`relative overflow-hidden rounded-xl border border-border shadow-[0_8px_30px_rgba(10,18,14,0.12)] ${
                    index % 2 === 1 ? 'md:order-last' : ''
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a screenshot of Montaro */}
                  <img
                    src={feature.shot.src}
                    width={feature.shot.width}
                    height={feature.shot.height}
                    alt={t(`features.${feature.key}.alt`)}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover object-top"
                  />
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: feature.color }}
                    className="absolute inset-x-0 bottom-0 h-1.5"
                  />
                </div>
                <div className="flex flex-col items-start gap-3">
                  <h3 className="text-2xl font-bold tracking-[-0.02em] md:text-3xl">
                    {t(`features.${feature.key}.title`)}
                  </h3>
                  <p className="max-w-md text-lg text-text-muted">
                    {t(`features.${feature.key}.body`)}
                  </p>
                  <Link
                    href={feature.href}
                    className="mt-2 inline-flex min-h-11 items-center rounded-full border border-text px-6 font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    {t(`features.${feature.key}.link`)}
                  </Link>
                </div>
              </Reveal>
            ))}
          </ul>
        </Reveal>

        {tabs.length > 0 ? (
          <Reveal
            as="section"
            labelledBy="landing-discover"
            className="flex flex-col gap-6 border-t border-border pt-10"
          >
            <h2 id="landing-discover" className="text-3xl font-bold tracking-[-0.02em]">
              {t('discover.title')}
            </h2>
            <DiscoverTabs tabs={tabs} />
          </Reveal>
        ) : null}

        <Reveal>
          <AppSection />
        </Reveal>

        <p className="max-w-3xl text-sm text-text-muted">{t('note')}</p>
      </div>
    </NearTrailsProvider>
  );
}

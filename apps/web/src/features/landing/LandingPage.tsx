import { getFormatter, getTranslations } from 'next-intl/server';

import { SearchBox } from '@/features/search/SearchBox';
import { Link } from '@/i18n/navigation';

import { LandingTrailCard } from './LandingTrailCard';
import { LegacyMapHash } from './LegacyMapHash';
import type { LandingData } from './load';
import { NearMeButton } from './NearMeButton';
import { GALLERY, HERO, type Photo } from './photos';

/** The marking colours (`MARKING_FILL` in @montaro/ui): the accents of the page (#653). */
const RED = '#D7263D';
const BLUE = '#1E5BB8';
const YELLOW = '#E8B400';

/** The three features, each with one of the landing photos (#656). */
const FEATURES = [
  { key: 'planner', href: '/plan', color: RED, photo: GALLERY[0] },
  { key: 'times', href: '/explore', color: BLUE, photo: GALLERY[1] },
  { key: 'offline', href: '/explore', color: YELLOW, photo: GALLERY[2] },
] as const;

const SHORTCUT =
  'mt-press inline-flex min-h-11 items-center justify-center rounded-full border border-white/40 bg-white/15 px-5 text-base font-semibold text-white backdrop-blur-sm hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70';

/** Author, licence and file page of a photo, as its free licence requires. */
async function Credit({ photo, className }: { photo: Photo; className?: string }) {
  const t = await getTranslations('landing');
  return (
    <span className={className}>
      {t('photos.credit', { author: photo.author })}{' '}
      <a href={photo.licenseUrl} rel="license noreferrer" className="underline">
        {photo.license}
      </a>
      {', '}
      <a href={photo.page} rel="noreferrer" className="underline">
        Wikimedia Commons
      </a>
    </span>
  );
}

function LinkColumn({
  id,
  title,
  more,
  children,
}: {
  id: string;
  title: string;
  more: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="text-lg font-semibold">
        {title}
      </h3>
      <ul className="flex flex-col gap-1">{children}</ul>
      <Link href="/explore" className="inline-flex min-h-11 items-center font-medium underline">
        {more}
      </Link>
    </section>
  );
}

const COLUMN_LINK = 'inline-flex min-h-9 items-center text-text-muted hover:text-text hover:underline';

/**
 * The page the app opens on, after the structure of the big outdoor apps (#656): a photo with the
 * search in the middle and three shortcuts, a row of real trails, three features, and link columns
 * for discovery. Everything comes from the Montaro API; nothing is invented or called safe.
 */
export async function LandingPage({ data }: { data: LandingData }) {
  const t = await getTranslations('landing');
  const format = await getFormatter();
  const { trails, links } = data;
  const hasLinks = links.massifs.length + links.parks.length + links.trails.length > 0;

  return (
    <div className="flex flex-col gap-16 pb-6">
      <LegacyMapHash />

      <section
        aria-labelledby="landing-title"
        className="relative isolate flex min-h-[520px] flex-col items-center justify-center overflow-hidden rounded-xl px-5 py-14 text-center text-white md:min-h-[600px]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local copy of a Commons file */}
        <img
          src={HERO.src}
          width={HERO.width}
          height={HERO.height}
          alt={t('photos.heroAlt')}
          fetchPriority="high"
          className="absolute inset-0 -z-20 h-full w-full object-cover"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[rgba(10,18,14,0.5)]" />
        <div className="flex w-full max-w-3xl flex-col items-center gap-6">
          <h1
            id="landing-title"
            className="text-4xl leading-[1.05] font-bold tracking-[-0.03em] text-balance md:text-6xl"
          >
            {t('hero.title')}
          </h1>
          <p className="max-w-xl text-lg text-white/90">{t('hero.lead')}</p>
          <div className="w-full max-w-2xl text-left text-text [&_input]:h-14 [&_input]:text-lg">
            <SearchBox />
          </div>
          <nav aria-label={t('hero.shortcuts')} className="flex flex-wrap justify-center gap-2">
            <Link href="/plan" className={SHORTCUT}>
              {t('hero.plan')}
            </Link>
            <Link href="/explore" className={SHORTCUT}>
              {t('hero.explore')}
            </Link>
            <NearMeButton className={SHORTCUT} />
          </nav>
        </div>
        <p className="absolute right-4 bottom-3 left-4 text-right text-xs text-white/75">
          {t(`photos.${HERO.key}`)} · <Credit photo={HERO} />
        </p>
      </section>

      <section aria-labelledby="landing-trails" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="landing-trails" className="text-3xl font-bold tracking-[-0.02em]">
            {t('trails.title')}
          </h2>
          <Link href="/explore" className="inline-flex min-h-11 items-center font-medium underline">
            {t('trails.more')}
          </Link>
        </div>
        {trails.kind === 'ok' && trails.trails.length > 0 ? (
          <ul
            aria-label={t('trails.title')}
            className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0"
          >
            {trails.trails.map((trail) => (
              <LandingTrailCard key={trail.id} trail={trail} />
            ))}
          </ul>
        ) : (
          <p role="status" className="rounded-md border border-border p-4 text-text-muted">
            {trails.kind === 'ok' ? t('trails.empty') : t('trails.unavailable')}
          </p>
        )}
      </section>

      <section aria-labelledby="landing-features" className="flex flex-col gap-5">
        <h2 id="landing-features" className="text-3xl font-bold tracking-[-0.02em]">
          {t('features.title')}
        </h2>
        <ul className="grid gap-6 md:grid-cols-3">
          {FEATURES.map((feature) => (
            <li key={feature.key} className="flex flex-col gap-3">
              <div className="relative overflow-hidden rounded-lg">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local copy of a Commons file */}
                <img
                  src={feature.photo.src}
                  width={feature.photo.width}
                  height={feature.photo.height}
                  alt={t('photos.alt', { name: t(`photos.${feature.photo.key}`) })}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover"
                />
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: feature.color }}
                  className="absolute inset-x-0 bottom-0 h-1.5"
                />
              </div>
              <h3 className="text-xl font-semibold">{t(`features.${feature.key}.title`)}</h3>
              <p className="text-text-muted">{t(`features.${feature.key}.body`)}</p>
              <Link
                href={feature.href}
                className="inline-flex min-h-11 items-center font-medium underline"
              >
                {t(`features.${feature.key}.link`)}
              </Link>
              <Credit photo={feature.photo} className="text-xs text-text-muted" />
            </li>
          ))}
        </ul>
      </section>

      {hasLinks ? (
        <section
          aria-labelledby="landing-discover"
          className="flex flex-col gap-6 border-t border-border pt-10"
        >
          <h2 id="landing-discover" className="text-2xl font-bold tracking-[-0.02em]">
            {t('discover.title')}
          </h2>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {links.massifs.length > 0 ? (
              <LinkColumn
                id="landing-massifs"
                title={t('discover.massifs')}
                more={t('discover.more')}
              >
                {links.massifs.map((area) => (
                  <li key={area.id}>
                    <Link
                      href={{ pathname: '/explore', query: { area_id: area.id } }}
                      className={COLUMN_LINK}
                    >
                      {t('discover.massifCount', {
                        name: area.name,
                        count: area.trailCount,
                        countText: format.number(area.trailCount),
                      })}
                    </Link>
                  </li>
                ))}
              </LinkColumn>
            ) : null}
            {links.parks.length > 0 ? (
              <LinkColumn id="landing-parks" title={t('discover.parks')} more={t('discover.more')}>
                {links.parks.map((area) => (
                  <li key={area.id}>
                    <Link
                      href={{ pathname: '/explore', query: { area_id: area.id } }}
                      className={COLUMN_LINK}
                    >
                      {area.name}
                    </Link>
                  </li>
                ))}
              </LinkColumn>
            ) : null}
            {links.trails.length > 0 ? (
              <LinkColumn id="landing-trail-links" title={t('discover.trails')} more={t('discover.more')}>
                {links.trails.map((trail) => (
                  <li key={trail.id}>
                    <Link
                      href={`/trails/${encodeURIComponent(trail.slug)}`}
                      className={COLUMN_LINK}
                    >
                      {trail.name.trim() || t('card.untitled')}
                    </Link>
                  </li>
                ))}
              </LinkColumn>
            ) : null}
          </div>
        </section>
      ) : null}

      <p className="max-w-3xl text-sm text-text-muted">{t('note')}</p>
    </div>
  );
}

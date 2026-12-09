import type { Marking } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { getTranslations } from 'next-intl/server';

import { TrailCard } from '@/features/explore/TrailCard';
import { SearchBox } from '@/features/search/SearchBox';
import { Link } from '@/i18n/navigation';

import { LegacyMapHash } from './LegacyMapHash';
import type { LandingTrails } from './load';
import { GALLERY, HERO, type Photo } from './photos';

/** The marking colours (`MARKING_FILL` in @montaro/ui): the accents of the page (#653). */
const RED = '#D7263D';
const BLUE = '#1E5BB8';
const YELLOW = '#E8B400';
const SPRUCE = '#17251E';

const PLATES: Marking[] = [
  { shape: 'stripe', color: 'red' },
  { shape: 'cross', color: 'blue' },
  { shape: 'triangle', color: 'yellow' },
  { shape: 'dot', color: 'red' },
];

const TOOLS = [
  { key: 'explore', href: '/explore', color: RED },
  { key: 'plan', href: '/plan', color: BLUE },
  { key: 'safety', href: '/safety', color: YELLOW },
] as const;

const GALLERY_COLORS = [RED, BLUE, YELLOW];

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

/**
 * The page the app opens on (#636, #653): a real mountain photo with the search and the way into
 * the map, the markings, a few mountains, real trails from the database and the tools.
 * Nothing here is invented or called safe.
 */
export async function LandingPage({ trails }: { trails: LandingTrails }) {
  const t = await getTranslations('landing');
  return (
    <div className="flex flex-col gap-16 pb-6">
      <LegacyMapHash />

      <section
        aria-labelledby="landing-title"
        className="relative isolate flex min-h-[560px] flex-col justify-end overflow-hidden rounded-xl text-white md:min-h-[640px]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a remote Commons file, shown as is */}
        <img
          src={HERO.src}
          width={HERO.width}
          height={HERO.height}
          alt={t('photos.heroAlt')}
          fetchPriority="high"
          className="absolute inset-0 -z-20 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(10,18,14,0.88)_0%,rgba(10,18,14,0.55)_45%,rgba(10,18,14,0.05)_80%)]"
        />
        <div className="flex flex-col gap-5 p-5 md:max-w-3xl md:p-12">
          <div className="flex gap-2" aria-hidden="true">
            {PLATES.map((marking) => (
              <MarkingBadge
                key={`${marking.shape}-${marking.color}`}
                marking={marking}
                size="md"
                showLabel={false}
                className="rounded-sm bg-white p-0.5"
              />
            ))}
          </div>
          <h1
            id="landing-title"
            className="text-4xl leading-[1.02] font-bold tracking-[-0.03em] text-balance md:text-7xl"
          >
            {t('hero.title')}
          </h1>
          <p className="max-w-xl text-lg text-white/90 md:text-xl">{t('hero.lead')}</p>
          <div className="max-w-xl text-text">
            <SearchBox />
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/explore"
              style={{ backgroundColor: RED }}
              className="mt-press inline-flex h-12 items-center rounded-control px-6 text-lg font-semibold text-white hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t('hero.openMap')}
            </Link>
            <Link
              href="/plan"
              style={{ color: SPRUCE }}
              className="mt-press inline-flex h-12 items-center rounded-control bg-white px-6 text-lg font-semibold hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t('hero.plan')}
            </Link>
          </div>
        </div>
        <p className="px-5 pb-3 text-xs text-white/75 md:absolute md:right-4 md:bottom-3 md:px-0 md:pb-0">
          {t(`photos.${HERO.key}`)} · <Credit photo={HERO} />
        </p>
      </section>

      <section
        aria-labelledby="landing-markings"
        style={{ backgroundColor: '#FFF1BF', color: SPRUCE }}
        className="grid gap-6 rounded-xl p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:p-10"
      >
        <div className="flex flex-col gap-2">
          <h2 id="landing-markings" className="text-3xl font-bold tracking-[-0.02em]">
            {t('markings.title')}
          </h2>
          <p className="max-w-2xl text-lg">{t('markings.body')}</p>
        </div>
        <ul className="flex flex-wrap gap-3" aria-label={t('markings.examples')}>
          {PLATES.map((marking) => (
            <li
              key={`${marking.shape}-${marking.color}`}
              className="rounded-md bg-white p-2 shadow-[0_1px_0_rgba(23,37,30,0.15)]"
            >
              <MarkingBadge marking={marking} size="lg" showLabel={false} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="landing-mountains" className="flex flex-col gap-5">
        <h2 id="landing-mountains" className="text-3xl font-bold tracking-[-0.02em]">
          {t('mountains.title')}
        </h2>
        <ul className="grid gap-5 md:grid-cols-3">
          {GALLERY.map((photo, index) => (
            <li key={photo.key} className="flex flex-col gap-2">
              <Link
                href={{ pathname: '/search', query: { q: photo.query } }}
                className="group relative block overflow-hidden rounded-lg"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a remote Commons file */}
                <img
                  src={photo.src}
                  width={photo.width}
                  height={photo.height}
                  alt={t('photos.alt', { name: t(`photos.${photo.key}`) })}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                />
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: GALLERY_COLORS[index % GALLERY_COLORS.length] }}
                  className="absolute inset-x-0 bottom-0 h-1.5"
                />
              </Link>
              <span className="text-xl font-semibold">{t(`photos.${photo.key}`)}</span>
              <Credit photo={photo} className="text-xs text-text-muted" />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="landing-trails" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="landing-trails" className="text-3xl font-bold tracking-[-0.02em]">
            {t('trails.title')}
          </h2>
          <Link href="/explore" className="inline-flex min-h-11 items-center font-medium underline">
            {t('trails.all')}
          </Link>
        </div>
        {trails.kind === 'ok' && trails.trails.length > 0 ? (
          // The cards keep the fixed height of the virtual list on Explore; here they take their own.
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 [&>li]:h-auto!">
            {trails.trails.map((trail) => (
              <TrailCard key={trail.id} trail={trail} />
            ))}
          </ul>
        ) : (
          <p role="status" className="rounded-md border border-border p-4 text-text-muted">
            {trails.kind === 'ok' ? t('trails.empty') : t('trails.unavailable')}
          </p>
        )}
      </section>

      <section aria-labelledby="landing-tools" className="flex flex-col gap-5">
        <h2 id="landing-tools" className="text-3xl font-bold tracking-[-0.02em]">
          {t('tools.title')}
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {TOOLS.map((tool) => (
            <li key={tool.key}>
              <Link
                href={tool.href}
                style={{ borderTopColor: tool.color }}
                className="flex h-full min-h-11 flex-col gap-1 rounded-md border border-t-[6px] border-border bg-surface p-5 hover:bg-surface-muted"
              >
                <span className="text-xl font-semibold">{t(`tools.${tool.key}.title`)}</span>
                <span className="text-text-muted">{t(`tools.${tool.key}.body`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="max-w-3xl text-sm text-text-muted">{t('note')}</p>
    </div>
  );
}

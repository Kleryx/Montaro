import type { Marking } from '@montaro/geo';
import { Button, MarkingBadge } from '@montaro/ui';
import { getTranslations } from 'next-intl/server';

import { TrailCard } from '@/features/explore/TrailCard';
import { SearchBox } from '@/features/search/SearchBox';
import { Link } from '@/i18n/navigation';

import { LegacyMapHash } from './LegacyMapHash';
import type { LandingTrails } from './load';

/** The plates of the trail post next to the title: the shapes and colours of Romanian markings. */
const POST: Marking[] = [
  { shape: 'stripe', color: 'red' },
  { shape: 'cross', color: 'blue' },
  { shape: 'triangle', color: 'yellow' },
  { shape: 'dot', color: 'red' },
  { shape: 'stripe', color: 'blue' },
];

const TOOLS = [
  { key: 'explore', href: '/explore' },
  { key: 'plan', href: '/plan' },
  { key: 'safety', href: '/safety' },
] as const;

/**
 * The page the app opens on (#636): what Montaro is, a search, the way into the map and the
 * planner, and a few real trails from the database. Nothing here is invented or called safe.
 */
export async function LandingPage({ trails }: { trails: LandingTrails }) {
  const t = await getTranslations('landing');
  return (
    <div className="flex flex-col gap-14 pb-6">
      <LegacyMapHash />
      <section aria-labelledby="landing-title" className="flex items-start gap-10 pt-4 md:pt-10">
        <div className="flex max-w-2xl min-w-0 flex-1 flex-col gap-6">
          <h1
            id="landing-title"
            className="text-4xl leading-[1.05] font-bold tracking-[-0.03em] text-balance md:text-6xl"
          >
            {t('hero.title')}
          </h1>
          <p className="max-w-xl text-lg text-text-muted">{t('hero.lead')}</p>
          <div className="max-w-xl">
            <SearchBox />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/explore">{t('hero.openMap')}</Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/plan">{t('hero.plan')}</Link>
            </Button>
          </div>
        </div>
        <figure className="hidden shrink-0 flex-col items-center md:flex" aria-hidden="true">
          <div className="flex flex-col gap-3 rounded-t-md border-x-[6px] border-t-[6px] border-[#5B4A3A] bg-[#F7F5EF] px-4 pt-4 pb-6">
            {POST.map((marking) => (
              <MarkingBadge
                key={`${marking.shape}-${marking.color}`}
                marking={marking}
                size="lg"
                showLabel={false}
              />
            ))}
          </div>
          <div className="h-16 w-[18px] bg-[#5B4A3A]" />
        </figure>
      </section>

      <section aria-labelledby="landing-markings" className="flex flex-col gap-2 border-t border-border pt-8">
        <h2 id="landing-markings" className="text-2xl font-semibold tracking-[-0.02em]">
          {t('markings.title')}
        </h2>
        <p className="max-w-2xl text-text-muted">{t('markings.body')}</p>
      </section>

      <section aria-labelledby="landing-trails" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="landing-trails" className="text-2xl font-semibold tracking-[-0.02em]">
            {t('trails.title')}
          </h2>
          <Link href="/explore" className="inline-flex min-h-11 items-center font-medium underline">
            {t('trails.all')}
          </Link>
        </div>
        {trails.kind === 'ok' && trails.trails.length > 0 ? (
          // The cards keep the fixed height of the virtual list on Explore; here they take their own.
          <ul className="grid gap-3 md:grid-cols-2 [&>li]:h-auto!">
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

      <section aria-labelledby="landing-tools" className="flex flex-col gap-4">
        <h2 id="landing-tools" className="text-2xl font-semibold tracking-[-0.02em]">
          {t('tools.title')}
        </h2>
        <ul className="grid gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-3">
          {TOOLS.map((tool) => (
            <li key={tool.key} className="bg-surface">
              <Link
                href={tool.href}
                className="flex h-full min-h-11 flex-col gap-1 p-5 hover:bg-surface-muted"
              >
                <span className="text-lg font-semibold">{t(`tools.${tool.key}.title`)}</span>
                <span className="text-text-muted">{t(`tools.${tool.key}.body`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="max-w-2xl text-sm text-text-muted">{t('note')}</p>
    </div>
  );
}

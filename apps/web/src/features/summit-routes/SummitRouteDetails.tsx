'use client';

import { type Marking, markingLabel, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { ElevationProfile } from '@/features/elevation-profile/ElevationProfile';
import { formatDurationRange, formatLength } from '@/features/trail-page/format';
import { Link } from '@/i18n/navigation';

import type { SummitLeg, SummitRoute } from './api';
import { SummitRouteMap } from './SummitRouteMap';

/** Title of an ascent: "Cabana Negoiu → Negoiu". */
export function useRouteTitle() {
  const t = useTranslations('summit-routes');
  return (route: Pick<SummitRoute, 'start' | 'peak_name'>) =>
    t('title', {
      start: route.start.name ?? t(`startKind.${route.start.kind}`),
      peak: route.peak_name ?? t('unknownPeak'),
    });
}

function Legs({ legs }: { legs: readonly SummitLeg[] }) {
  const t = useTranslations('summit-routes');
  const format = useFormatter();
  const locale = useLocale() as MarkingLocale;
  return (
    <ol className="grid gap-2" aria-label={t('legs', { count: legs.length })}>
      {legs.map((leg, i) => {
        const marking = (leg.marking ?? null) as Marking | null;
        const label = markingLabel(marking, locale);
        return (
          <li key={`${leg.trail_id}-${i}`} className="flex items-start gap-2 text-sm">
            <span className="mt-0.5 shrink-0 tabular-nums text-text-muted">{i + 1}.</span>
            <MarkingBadge marking={marking} label={label} size="sm" showLabel={false} />
            <span className="min-w-0">
              {leg.slug ? (
                <Link href={`/trails/${leg.slug}`} className="font-medium underline-offset-2 hover:underline">
                  {leg.name ?? t('unnamedTrail')}
                </Link>
              ) : (
                <span className="font-medium">{leg.name ?? t('unnamedTrail')}</span>
              )}
              <span className="text-text-muted"> · {formatLength(leg.length_m, format.number)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Stats, the marked trails followed in order, the map and the profile of an ascent. */
export function SummitRouteDetails({ route }: { route: SummitRoute }) {
  const t = useTranslations('summit-routes');
  const format = useFormatter();
  const [cursor, setCursor] = useState<number | null>(null);
  const unknown = t('unknown');
  const stats: Array<[string, string]> = [
    [t('stats.length'), formatLength(route.length_m, format.number)],
    [t('stats.ascent'), route.ascent_m === null ? unknown : `${format.number(route.ascent_m)} m`],
    [t('stats.descent'), route.descent_m === null ? unknown : `${format.number(route.descent_m)} m`],
    [t('stats.durationUp'), route.duration_s === null ? unknown : formatDurationRange(route.duration_s)],
    [t('stats.durationDown'), route.duration_down_s === null ? unknown : formatDurationRange(route.duration_down_s)],
    [t('stats.sac'), route.max_sac ?? unknown],
  ];
  const profile = route.profile;
  return (
    <div className="grid gap-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-2">
        <h4 className="text-sm font-semibold">{t('legsTitle')}</h4>
        <Legs legs={route.legs} />
      </div>
      <SummitRouteMap route={route} label={t('mapLabel')} />
      {profile && profile.distances_m.length > 1 ? (
        <ElevationProfile
          distances={profile.distances_m}
          elevations={profile.elevations_m}
          parts={[{ start_index: 0, end_index: profile.distances_m.length - 1 }]}
          steepest={[]}
          cursor={cursor}
          onCursorChange={setCursor}
        />
      ) : (
        <p className="text-sm text-text-muted">{t('noProfile')}</p>
      )}
    </div>
  );
}

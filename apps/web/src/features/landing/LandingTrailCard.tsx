import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';

import type { TrailSummary } from '@/features/explore/api';
import { Link } from '@/i18n/navigation';

/** The massif of a trail; without one, the first named area; without that, `null`. */
export function areaOf(trail: TrailSummary): string | null {
  const named = trail.areas.filter((area) => area.name?.trim());
  return (named.find((area) => area.kind === 'massif') ?? named[0])?.name ?? null;
}

/**
 * One card of the trail row (#656): the marking on a neutral background (there is no cover photo
 * until #638), the name, the area, the marking, the effort, the length and the estimated time.
 * Every missing value says "unknown"; nothing is shown as 0 and no rating is made up.
 */
export async function LandingTrailCard({ trail }: { trail: TrailSummary }) {
  const t = await getTranslations('landing');
  const format = await getFormatter();
  const locale = (await getLocale()) as MarkingLocale;
  const unknown = t('card.unknown');
  const marking = trail.marking ?? null;

  const length =
    trail.length_m === null
      ? unknown
      : trail.length_m < 1000
        ? t('card.lengthM', { value: format.number(Math.round(trail.length_m)) })
        : t('card.lengthKm', {
            value: format.number(trail.length_m / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          });

  let duration = unknown;
  if (trail.duration_s !== null) {
    const minutes = Math.max(1, Math.round(trail.duration_s / 60));
    const hours = Math.floor(minutes / 60);
    duration =
      minutes % 60 === 0
        ? t('card.hours', { hours })
        : t('card.hoursMinutes', { hours, minutes: minutes % 60 });
  }

  const effort =
    trail.effort !== null && trail.effort >= 1 && trail.effort <= 4
      ? t('card.effortValue', {
          value: t(`card.effortLevel.${trail.effort}` as 'card.effortLevel.1'),
          level: trail.effort,
        })
      : unknown;

  const markingText = marking && marking.shape !== 'unknown' ? markingLabel(marking, locale) : unknown;
  const title =
    trail.name.trim() ||
    (trail.from_name && trail.to_name ? `${trail.from_name} → ${trail.to_name}` : t('card.untitled'));

  const facts = [
    { key: 'length', label: t('card.length'), value: length },
    { key: 'duration', label: t('card.duration'), value: duration },
    { key: 'effort', label: t('card.effort'), value: effort },
    { key: 'marking', label: t('card.marking'), value: markingText },
  ];

  return (
    <li className="w-[min(78vw,300px)] shrink-0 snap-start">
      <Link
        href={`/trails/${encodeURIComponent(trail.slug)}`}
        className="group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span
          aria-hidden="true"
          className="flex aspect-[16/9] items-center justify-center bg-[repeating-linear-gradient(135deg,#EEF1EC_0_14px,#E4E9E2_14px_28px)]"
        >
          {marking ? (
            <MarkingBadge
              marking={marking}
              size="lg"
              showLabel={false}
              className="rounded-md bg-white p-2 shadow-[0_1px_0_rgba(23,37,30,0.15)] transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
            />
          ) : null}
        </span>
        <span className="flex flex-1 flex-col gap-3 p-4">
          <span className="flex flex-col gap-0.5">
            <span className="line-clamp-2 text-lg leading-snug font-semibold">{title}</span>
            <span className="text-sm text-text-muted">{areaOf(trail) ?? `${t('card.area')}: ${unknown}`}</span>
          </span>
          <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            {facts.map((fact) => (
              <div key={fact.key} className="flex min-w-0 flex-col">
                <dt className="text-xs text-text-muted">{fact.label}</dt>
                <dd className="truncate font-medium">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </span>
      </Link>
    </li>
  );
}

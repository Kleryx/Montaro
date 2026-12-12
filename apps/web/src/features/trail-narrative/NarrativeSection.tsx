'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { Button, MarkingBadge } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { memo, useMemo, useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { useTrailPage } from '@/features/trail-page/context';
import { fetchProfile, profileKey } from '@/features/trail-profile/api';

import { buildNarrative, type NarrativeItem } from './narrative';

/** A long trail has hundreds of places: the list starts short and grows on request. */
const INITIAL_ITEMS = 50;
const MORE_ITEMS = 100;

/** The trail described step by step, as plain text built from its data, for screen readers. */
export function NarrativeSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-narrative');
  const locale = useLocale() as 'ro' | 'en';
  const { direction } = useTrailPage();
  const query = useQuery({
    queryKey: profileKey(trail.slug, direction),
    queryFn: ({ signal }) => fetchProfile(trail.slug, direction, signal),
    retry: false,
  });
  const pending = query.isPending;
  // Without a profile (not ready, or an error) the description shows what is known and
  // "unknown" for the rest.
  const items = useMemo(
    () => (pending ? [] : buildNarrative(trail, query.data ?? null, locale, direction)),
    [pending, trail, query.data, locale, direction],
  );

  const [visible, setVisible] = useState(INITIAL_ITEMS);
  const shown = items.length > visible ? items.slice(0, visible) : items;
  const hidden = items.length - shown.length;

  return (
    <section aria-labelledby="trail-narrative-title" className="flex flex-col gap-3">
      <h2 id="trail-narrative-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      {pending ? (
        <p role="status" className="text-text-muted">
          {t('loading')}
        </p>
      ) : (
        <>
          <NarrativeList items={shown} marking={trail.marking} locale={locale} />
          {hidden > 0 ? (
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => setVisible((value) => value + MORE_ITEMS)}
            >
              {t('showMore', { count: hidden })}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * The list itself, memoized: the page state changes on every pointer move over the map, and the
 * steps must not be rendered again for that.
 */
const NarrativeList = memo(function NarrativeList({
  items,
  marking,
  locale,
}: {
  items: NarrativeItem[];
  marking: TrailDetail['marking'];
  locale: 'ro' | 'en';
}) {
  const t = useTranslations('trail-narrative');
  const unknown = t('unknown');
  const altitude = (value: string | null) =>
    value === null ? t('altitudeUnknown') : t('altitude', { value });

  function text(item: NarrativeItem): string {
    switch (item.kind) {
      case 'marking':
        return item.marking === null
          ? t('markingUnknown')
          : t('marking', { marking: item.marking });
      case 'gap':
        return t('gap', { from: item.from, to: item.to });
      case 'stage':
        return t('stage', {
          from: item.from ?? t('startFallback'),
          to: item.to ?? t('endFallback'),
          fromAltitude: altitude(item.fromAltitude),
          toAltitude: altitude(item.toAltitude),
          distance: item.distance ?? t('distanceUnknown'),
          ascent: item.ascent === null ? t('ascentUnknown') : t('ascent', { value: item.ascent }),
          descent:
            item.descent === null ? t('descentUnknown') : t('descent', { value: item.descent }),
        });
      case 'summary':
        return t('summary', {
          length: item.length ?? unknown,
          ascent: item.ascent ?? unknown,
          descent: item.descent ?? unknown,
          hasDuration: item.duration === null ? 'no' : 'yes',
          hours: item.duration?.hours ?? 0,
          minutes: item.duration?.minutes ?? 0,
        });
    }
  }

  return (
    <ol className="flex list-decimal flex-col gap-2 ps-6">
      {items.map((item, index) => (
        <li key={index}>
          {item.kind === 'marking' && item.marking !== null ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              {/* The sentence names the marking in words; the badge only repeats it. */}
              <MarkingBadge
                marking={marking}
                label={markingLabel(marking, locale as MarkingLocale)}
                size="sm"
                showLabel={false}
              />
              <span>{text(item)}</span>
            </span>
          ) : (
            text(item)
          )}
        </li>
      ))}
    </ol>
  );
});

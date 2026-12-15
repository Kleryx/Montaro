'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { useTrailPage } from '@/features/trail-page/context';
import { poiCategory, poiIcon } from '@/features/trail-page/TrailLists';

// The chart draws its plot area between these margins of its 640 px wide viewBox.
const LEFT_SHARE = (56 / 640) * 100;
const RIGHT_SHARE = (14 / 640) * 100;
/** Markers closer than this, in pixels, are shown as one (the marker is 28 px wide). */
const GROUP_GAP_PX = 32;
/** What is worth finding on the profile: water, shelter, summits and sights (not parking, bus…). */
const SHOWN = new Set([
  'peak',
  'saddle',
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'camp_site',
  'spring',
  'drinking_water',
  'viewpoint',
  'waterfall',
  'lake',
]);

/**
 * The places on the trail (water, huts, peaks, viewpoints…) under the profile, at their kilometre:
 * pointing at one moves the profile cursor and the map marker there.
 */
export function ProfilePois({ trail, total }: { trail: TrailDetail; total: number }) {
  const t = useTranslations('trail-page');
  const tProfile = useTranslations('trail-profile');
  const format = useFormatter();
  const { direction, highlightDistance } = useTrailPage();
  const isReverse = direction === 'reverse';
  const listRef = useRef<HTMLUListElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const gap = width > 0 ? (GROUP_GAP_PX / width) * 100 : 8;

  const groups = useMemo(() => {
    if (total <= 0) return [];
    const items = trail.pois
      .filter((poi) => SHOWN.has(poiCategory(poi.category)))
      .map((poi) => {
        const along = Math.min(
          total,
          Math.max(0, isReverse ? total - poi.distance_along_m : poi.distance_along_m),
        );
        return { poi, along, share: (along / total) * 100 };
      })
      .sort((a, b) => a.along - b.along);
    const result: { share: number; along: number; items: typeof items }[] = [];
    for (const item of items) {
      const last = result.at(-1);
      if (last && item.share - last.share < gap) last.items.push(item);
      else result.push({ share: item.share, along: item.along, items: [item] });
    }
    return result;
  }, [trail.pois, total, isReverse, gap]);

  if (groups.length === 0) return null;

  return (
    <ul
      ref={listRef}
      aria-label={tProfile('poisLabel')}
      className="relative m-0 h-9 list-none p-0"
      style={{ marginLeft: `${LEFT_SHARE}%`, marginRight: `${RIGHT_SHARE}%` }}
    >
      {groups.map((group) => {
        const first = group.items[0];
        if (!first) return null;
        const label = group.items
          .map(({ poi, along }) => {
            const name = poi.name ?? t(`pois.category.${poiCategory(poi.category)}`);
            const km = format.number(along / 1000, { maximumFractionDigits: 1 });
            const ele = poi.ele_m === null ? '' : ` · ${format.number(Math.round(poi.ele_m))} m`;
            return tProfile('poiAt', { name, km }) + ele;
          })
          .join('\n');
        // The page context counts metres along the forward geometry.
        const forward = first.poi.distance_along_m;
        return (
          <li
            key={first.poi.id}
            className="absolute top-0"
            style={{ left: `${Math.min(100, group.share)}%`, transform: 'translateX(-50%)' }}
          >
            <button
              type="button"
              title={label}
              aria-label={label}
              onMouseEnter={() => highlightDistance(forward)}
              onMouseLeave={() => highlightDistance(null)}
              onFocus={() => highlightDistance(forward)}
              onBlur={() => highlightDistance(null)}
              onClick={() => highlightDistance(forward)}
              className="mt-press relative flex size-7 items-center justify-center rounded-full border border-border bg-surface text-text shadow-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span aria-hidden="true" className="[&_svg]:size-4">
                {poiIcon(first.poi.category)}
              </span>
              {group.items.length > 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-chrome px-1 text-[10px] leading-4 font-bold text-on-chrome"
                >
                  {group.items.length}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

'use client';

import type { MarkingLocale } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import type { SearchItem, SearchType } from './api';
import { formatLength, trailMarkingText } from './hit';
import { Highlight } from './Highlight';

/** Inner SVG shapes per type, drawn in the app's outline style (24x24, currentColor). */
export type IconType = SearchType | 'all' | 'hut';

const ICONS: Record<IconType, React.ReactNode> = {
  // A trail: a winding path between a start dot and an end dot.
  trail: (
    <>
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16" strokeDasharray="2.5 2.5" />
    </>
  ),
  poi: (
    <path d="M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21zM12 7.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />
  ),
  area: <path d="M4 5h16v14H4zM4 12h16M12 5v14" />,
  // A hut: a pitched roof over a door.
  hut: <path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-5h4v5" />,
  all: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
};

export function TypeIcon({
  type,
  size = 20,
  className = 'shrink-0 text-text-muted',
}: {
  type: IconType;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {ICONS[type]}
    </svg>
  );
}

/** Huts, refuges and shelters are places, shown under their own group in the palette. */
const HUT_CATEGORIES = ['alpine_hut', 'wilderness_hut', 'shelter'];
export function isHut(item: SearchItem): boolean {
  return item.type === 'poi' && HUT_CATEGORIES.includes(item.category ?? '');
}

/** One result: icon, name and, for trails, the marking as symbol and text plus the length. */
export function ResultRow({ item, highlight }: { item: SearchItem; highlight?: string }) {
  const t = useTranslations('search');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();

  let detail: React.ReactNode = null;
  if (item.type === 'trail') {
    const length =
      item.length_m == null
        ? t('unknownLength')
        : formatLength(item.length_m, (value, options) => format.number(value, options));
    detail = (
      <span className="flex flex-wrap items-center gap-x-2 text-sm text-text-muted">
        <MarkingBadge
          size="sm"
          marking={item.marking ?? null}
          label={trailMarkingText(item, locale)}
        />
        <span aria-hidden="true">·</span>
        <span>{length}</span>
      </span>
    );
  } else {
    const category = item.category ? t(`category.${item.category}` as 'category.peak') : null;
    const text = [category, item.subtitle].filter(Boolean).join(' · ');
    detail = text ? <span className="text-sm text-text-muted">{text}</span> : null;
  }

  return (
    <span className="flex items-start gap-3">
      <TypeIcon type={isHut(item) ? 'hut' : item.type} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-text">
          {highlight ? <Highlight text={item.name} query={highlight} /> : item.name}
        </span>
        {detail}
      </span>
    </span>
  );
}

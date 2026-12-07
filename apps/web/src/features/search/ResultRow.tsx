'use client';

import type { MarkingLocale } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import type { SearchItem, SearchType } from './api';
import { formatLength, trailMarkingText } from './hit';

const ICONS: Record<SearchType, string> = {
  trail: 'M3 17l5-8 4 5 3-4 6 7z',
  poi: 'M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21z',
  area: 'M4 5h16v14H4zM4 12h16M12 5v14',
};

export function TypeIcon({ type }: { type: SearchType }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      className="shrink-0 text-text-muted"
    >
      <path d={ICONS[type]} />
    </svg>
  );
}

/** One result: icon, name and, for trails, the marking as symbol and text plus the length. */
export function ResultRow({ item }: { item: SearchItem }) {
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
      <TypeIcon type={item.type} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-text">{item.name}</span>
        {detail}
      </span>
    </span>
  );
}

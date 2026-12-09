'use client';

import { Button, Skeleton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

import { ErrorState } from '@/components/ErrorState';

import { useMassifs } from './useMassifs';

/**
 * The first screen of the list: the mountain groups (`areas.kind = massif`) with their trail
 * counts. Picking one (`area_id` in the URL) shows only its trails, the map frames it, and "All
 * areas" comes back here. Without any massif in the database it says so and shows the usual list.
 * A `bbox` in the URL ("search this area") or "Show all trails" also skips the picker.
 */
export function AreaStep({
  areaId,
  hasBbox,
  onPick,
  children,
}: {
  areaId: string | null;
  hasBbox: boolean;
  /** `null` clears the area ("All areas"). */
  onPick: (id: string | null) => void;
  /** The trail list. */
  children: ReactNode;
}) {
  const t = useTranslations('explore');
  const massifs = useMassifs();
  const [browseAll, setBrowseAll] = useState(false);
  const items = massifs.data?.items ?? [];

  if (areaId) {
    // A link carries just the id; the name comes from the massif list.
    const name = items.find((massif) => massif.id === areaId)?.name ?? t('massifs.unknownName');
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-text">{name}</h2>
          <Button
            variant="secondary"
            onClick={() => {
              setBrowseAll(false);
              onPick(null);
            }}
          >
            {t('massifs.allAreas')}
          </Button>
        </div>
        {children}
      </div>
    );
  }

  if (hasBbox) return <>{children}</>;

  if (massifs.isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton label={t('massifs.loading')} className="h-6 w-40" />
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-11 w-full" />
        ))}
      </div>
    );
  }
  if (massifs.isError) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorState message={t('massifs.error')} onRetry={() => void massifs.refetch()} />
        {children}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="text-sm text-text-muted">
          {t('massifs.none')}
        </p>
        {children}
      </div>
    );
  }
  if (browseAll) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setBrowseAll(false)}>
            {t('massifs.allAreas')}
          </Button>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-text">{t('massifs.title')}</h2>
      <p className="text-sm text-text-muted">{t('massifs.hint')}</p>
      <ul aria-label={t('massifs.label')} className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((massif) => (
          <li key={massif.id}>
            <button
              type="button"
              onClick={() => onPick(massif.id)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-2 text-left text-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <span className="font-medium">{massif.name}</span>
              <span className="shrink-0 text-sm text-text-muted">
                {t('list.count', { count: massif.trail_count })}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={() => setBrowseAll(true)}>
        {t('massifs.showAll')}
      </Button>
    </div>
  );
}

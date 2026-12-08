'use client';

import { Button, Sheet, type SheetSnap } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';

import { ActiveFiltersCount } from '../explore-filters/ActiveFiltersCount';
import { FiltersPanel } from '../explore-filters/FiltersPanel';
import { useTrailFilters } from '../explore-filters/useTrailFilters';
import { MapView } from '../map';
import { TerrainToggle } from '../map-terrain';
import { SearchBox } from '../search/SearchBox';
import { type Bbox, formatBbox } from './api';
import { ExploreMap } from './ExploreMap';
import { TrailList } from './TrailList';
import { useMediaQuery } from './useMediaQuery';
import { useTrails } from './useTrails';

/** Panel width on desktop, in px; below 768 px the list is a bottom sheet. */
export const PANEL_WIDTH = 400;

/** The Explore page: the map, the list, the search and the filters, all on the URL. */
export function ExplorePage() {
  const t = useTranslations('explore');
  const tf = useTranslations('explore-filters');
  const desktop = useMediaQuery('(min-width: 768px)', true);
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { filters, reset } = useTrailFilters();
  const trails = useTrails();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [snap, setSnap] = useState<SheetSnap>(50);
  const [clamped, setClamped] = useState(false);

  const searchArea = useCallback(
    (bbox: Bbox, wasClamped: boolean) => {
      const next = new URLSearchParams(searchParams.toString());
      next.set('bbox', formatBbox(bbox));
      next.delete('cursor');
      setClamped(wasClamped);
      router.replace(`${pathname}?${next.toString()}${window.location.hash}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const list = (
    <TrailList
      trails={trails}
      highlightedId={highlightedId}
      onHighlight={setHighlightedId}
      onReset={reset}
    />
  );
  const note = clamped ? (
    <p role="status" className="mb-2 text-sm text-text-muted">
      {t('searchAreaClamped')}
    </p>
  ) : null;

  return (
    <div className="relative left-1/2 -mt-6 -mb-8 flex h-[calc(100dvh-8rem)] w-screen -translate-x-1/2 flex-col md:h-[calc(100dvh-4.5rem)]">
      <h1 className="sr-only">{t('title')}</h1>
      <div
        role="search"
        aria-label={t('toolbar')}
        className="z-10 flex items-center gap-2 border-b border-border bg-surface p-2"
      >
        <div className="min-w-0 flex-1 md:max-w-xl">
          <SearchBox />
        </div>
        <Button variant="secondary" onClick={() => setFiltersOpen(true)}>
          {tf('open')}
          <ActiveFiltersCount />
        </Button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        {desktop ? (
          <aside
            aria-label={t('list.title')}
            style={{ width: PANEL_WIDTH }}
            className="shrink-0 overflow-y-auto border-r border-border bg-surface p-3"
          >
            {note}
            {list}
          </aside>
        ) : null}
        <div className="relative min-w-0 flex-1">
          <MapView syncUrl className="rounded-none">
            <ExploreMap
              trails={trails.items}
              highlightedId={highlightedId}
              bbox={searchParams.get('bbox')}
              frameKey={filters.areaId}
              onSearchArea={searchArea}
            />
            <TerrainToggle />
          </MapView>
        </div>
      </div>
      {!desktop ? (
        <>
          <Sheet
            title={t('sheet.title')}
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            snap={snap}
            onSnapChange={setSnap}
            expandLabel={t('sheet.expand')}
            collapseLabel={t('sheet.collapse')}
            closeLabel={t('sheet.close')}
          >
            {note}
            {list}
          </Sheet>
          {!sheetOpen ? (
            <Button
              className="absolute bottom-20 left-1/2 -translate-x-1/2"
              onClick={() => setSheetOpen(true)}
            >
              {t('sheet.show')}
            </Button>
          ) : null}
        </>
      ) : null}
      <FiltersPanel open={filtersOpen} onOpenChange={setFiltersOpen} />
    </div>
  );
}

'use client';

import { Button, Sheet, type SheetSnap } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { EXPLORE_PANEL_OFFSET, useGlassTone } from '@/components/glass';
import { usePathname, useRouter } from '@/i18n/navigation';

import { ActiveFiltersCount } from '../explore-filters/ActiveFiltersCount';
import { FiltersPanel } from '../explore-filters/FiltersPanel';
import { QuickEffortFilters } from '../explore-filters/QuickEffortFilters';
import { useTrailFilters } from '../explore-filters/useTrailFilters';
import { MapView } from '../map';
import { CompareBar } from '../trail-compare/CompareBar';
import { LegendButton } from '../map-layers';
import { TerrainToggle } from '../map-terrain';
import { SearchBox } from '../search/SearchBox';
import { type Bbox, formatBbox } from './api';
import { AreaStep } from './AreaStep';
import { ExploreMap } from './ExploreMap';
import { TrailList } from './TrailList';
import { useTrails } from './useTrails';

/**
 * The Explore page: the map fills the screen, and the search, the filters, the map buttons, the
 * list and the navigation float over it on opaque panels (no glass since #604). Everything stays
 * on the URL.
 *
 * Vertical rhythm (12 px margin): the white block with the search row (44 px) and the effort
 * chips (44 px) ends at ~124 px; the map buttons and "search this area" start at 134 px. The
 * attribution and the scale sit under the block on phones and in the bottom-right corner from
 * 768 px. From 768 px the list is a 384 px panel on the left (`EXPLORE_PANEL_OFFSET`), and the
 * rest moves to its right.
 */
export function ExplorePage() {
  const t = useTranslations('explore');
  const tf = useTranslations('explore-filters');
  const tone = useGlassTone();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { filters, reset } = useTrailFilters();
  const trails = useTrails();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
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

  // The area step of the list: a massif is `area_id` in the URL; the bbox of a search is dropped.
  const pickArea = useCallback(
    (id: string | null) => {
      const next = new URLSearchParams(searchParams.toString());
      if (id) next.set('area_id', id);
      else next.delete('area_id');
      next.delete('bbox');
      next.delete('cursor');
      setClamped(false);
      router.replace(`${pathname}?${next.toString()}${window.location.hash}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  return (
    <div className="fixed inset-x-0 top-0 bottom-0 z-0 overflow-hidden md:top-14">
      <h1 className="sr-only">{t('title')}</h1>
      <MapView
        syncUrl
        glass
        controls={
          <>
            <TerrainToggle glass />
            <LegendButton />
          </>
        }
        controlsClassName="absolute top-[134px] right-3"
        infoClassName="absolute top-[134px] left-3 md:top-auto md:right-4 md:bottom-4 md:left-auto md:items-end"

      >
        <ExploreMap
          trails={trails.items}
          highlightedId={highlightedId}
          bbox={searchParams.get('bbox')}
          frameKey={filters.areaId}
          onSearchArea={searchArea}
        />
      </MapView>
      {/* One white block: the search with the Filters button, and under it the effort levels.
          The right margin keeps it clear of the floating header actions. */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-10 p-3 pr-[76px] md:pr-3 ${EXPLORE_PANEL_OFFSET}`}
      >
        <div className="pointer-events-auto flex flex-col gap-2 rounded-control bg-surface p-2 text-text shadow-raised xl:max-w-2xl">
          <div role="search" aria-label={t('toolbar')} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchBox glass />
            </div>
            <Button
              variant="secondary"
              className="h-11 shrink-0 px-4"
              onClick={() => setFiltersOpen(true)}
            >
              {tf('open')}
              <ActiveFiltersCount />
            </Button>
          </div>
          <div className="-mx-2 overflow-x-auto px-2 [scrollbar-width:none]">
            <QuickEffortFilters />
          </div>
        </div>
      </div>
      <Sheet
        variant="glass"
        tone={tone}
        title={t('sheet.title')}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        snap={snap}
        onSnapChange={setSnap}
        expandLabel={t('sheet.expand')}
        collapseLabel={t('sheet.collapse')}
        closeLabel={t('sheet.close')}
      >
        {/* Below 768 px the navigation floats over the bottom of the sheet: the list scrolls past it. */}
        <div className="pt-2 pb-[96px] md:pb-0">
          {clamped ? (
            <p role="status" className="mb-2 text-sm">
              {t('searchAreaClamped')}
            </p>
          ) : null}
          <AreaStep areaId={filters.areaId} hasBbox={searchParams.has('bbox')} onPick={pickArea}>
            <TrailList
              trails={trails}
              highlightedId={highlightedId}
              onHighlight={setHighlightedId}
              onReset={reset}
              glass
            />
          </AreaStep>
        </div>
      </Sheet>
      <CompareBar />
      {!sheetOpen ? (
        <Button
          variant="glass"
          tone={tone}
          className={`absolute bottom-[calc(104px+env(safe-area-inset-bottom))] left-1/2 z-10 h-[52px] -translate-x-1/2 px-6 md:bottom-auto md:top-[134px] md:translate-x-0 ${EXPLORE_PANEL_OFFSET}`}
          onClick={() => setSheetOpen(true)}
        >
          {t('sheet.show')}
        </Button>
      ) : null}
      <FiltersPanel open={filtersOpen} onOpenChange={setFiltersOpen} />
    </div>
  );
}

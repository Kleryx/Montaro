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
import { TerrainToggle } from '../map-terrain';
import { SearchBox } from '../search/SearchBox';
import { type Bbox, formatBbox } from './api';
import { ExploreMap } from './ExploreMap';
import { TrailList } from './TrailList';
import { useTrails } from './useTrails';

/**
 * The Explore page: the map fills the screen, and the search, the filters, the map buttons, the
 * list and the navigation float over it as clear glass (#315, #461). Everything stays on the URL.
 *
 * Vertical rhythm of the floating chrome (16 px margin): the search row (52 px) and the chips
 * (44 px) end at 122 px; the map buttons and "search this area" start at 134 px; the attribution
 * and the scale at 190 px. From 768 px the list is a 384 px glass panel on the left
 * (`EXPLORE_PANEL_OFFSET`), and the rest moves to its right.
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

  return (
    <div className="fixed inset-0 z-0 overflow-hidden">
      <h1 className="sr-only">{t('title')}</h1>
      <MapView
        syncUrl
        glass
        controls={<TerrainToggle glass />}
        controlsClassName="absolute top-[134px] right-4"
        infoClassName={`absolute top-[190px] left-4 ${EXPLORE_PANEL_OFFSET}`}
      >
        <ExploreMap
          trails={trails.items}
          highlightedId={highlightedId}
          bbox={searchParams.get('bbox')}
          frameKey={filters.areaId}
          onSearchArea={searchArea}
        />
      </MapView>
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2.5 p-4 ${EXPLORE_PANEL_OFFSET}`}
      >
        {/* The right padding keeps the search clear of the floating header actions. */}
        <div
          role="search"
          aria-label={t('toolbar')}
          className="pointer-events-auto flex items-center gap-2.5 pr-[62px] xl:pr-[340px]"
        >
          <div className="min-w-0 flex-1 xl:max-w-xl">
            <SearchBox glass />
          </div>
          <Button
            variant="glass"
            tone={tone}
            className="h-[52px] shrink-0 px-5"
            onClick={() => setFiltersOpen(true)}
          >
            {tf('open')}
            <ActiveFiltersCount />
          </Button>
        </div>
        {/* Room below for the chips' shadow (overflow-x also clips vertically); that room lets map
            clicks through, only the chips take them. */}
        <div className="pointer-events-none -mx-4 -mt-2 -mb-10 overflow-x-auto px-4 pt-2 pb-10 [scrollbar-width:none] *:pointer-events-auto">
          <QuickEffortFilters tone={tone} />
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
          <TrailList
            trails={trails}
            highlightedId={highlightedId}
            onHighlight={setHighlightedId}
            onReset={reset}
            glass
          />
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

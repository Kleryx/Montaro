'use client';

import {
  Sheet,
  SheetPlacementProvider,
  type SheetPlacement,
  type SheetSnap,
} from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { EXPLORE_PANEL_OFFSET, useGlassTone } from '@/components/glass';
import { usePathname, useRouter } from '@/i18n/navigation';

import { FiltersPanel } from '../explore-filters/FiltersPanel';
import { QuickEffortFilters } from '../explore-filters/QuickEffortFilters';
import { useTrailFilters } from '../explore-filters/useTrailFilters';
import { MapView } from '../map';
import { FullscreenButton } from '../map/MapControls';
import { LayerChoicesProvider, LegendButton, MapLayers } from '../map-layers';
import { TerrainToggle } from '../map-terrain';
import { SearchBox } from '../search/SearchBox';
import { CompareBar } from '../trail-compare/CompareBar';
import { type Bbox, formatBbox } from './api';
import { AreaStep } from './AreaStep';
import { ExploreMap } from './ExploreMap';
import { TrailList } from './TrailList';
import { useMediaQuery } from './useMediaQuery';
import { useTrails } from './useTrails';

const buttonClass =
  'mt-press relative inline-flex size-11 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function MapButton({
  label,
  pressed,
  badge,
  onClick,
  buttonRef,
  children,
}: {
  label: string;
  pressed: boolean;
  badge?: ReactNode;
  onClick: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`${buttonClass} ${pressed ? 'bg-brand text-on-brand' : 'text-text hover:bg-surface-muted'}`}
    >
      <span aria-hidden="true" className="inline-flex">
        {children}
      </span>
      {badge}
    </button>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  );
}

function FiltersIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </svg>
  );
}

/** A small dot or number on a map button. */
function Badge({ children }: { children?: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute top-1 right-1 inline-flex items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-on-brand ring-2 ring-surface ${children ? 'h-5 min-w-5 px-1' : 'size-3'}`}
    >
      {children}
    </span>
  );
}

// Where the side panels sit on Explore (#696, #703, #728): on a phone above the bottom bar (57 px)
// and, for the list, clear of the map's button column (12 + 48 + 12 px); from 768 px below the
// fixed top bar (56 px) and the left toolbar (12 + 48 + 12 px). Same numbers as before in `explore.css`.
const FILTERS_PLACEMENT =
  'bottom-[calc(57px_+_env(safe-area-inset-bottom))] max-h-[calc(100dvh_-_57px_-_env(safe-area-inset-bottom)_-_76px)] md:top-[128px] md:bottom-0 md:max-h-none';
const LIST_PLACEMENT =
  'bottom-[calc(69px_+_env(safe-area-inset-bottom))] max-h-[calc(100dvh_-_69px_-_env(safe-area-inset-bottom)_-_76px)] right-[72px] md:top-[128px] md:bottom-3 md:max-h-none';
const EXPLORE_SHEET_PLACEMENT: SheetPlacement = { solid: FILTERS_PLACEMENT };

/**
 * The Explore page: the map fills the screen, and the map buttons, the list and the navigation
 * float over it on opaque panels (no glass since #604). Everything stays on the URL.
 *
 * Layout (#696, #728), 12 px margin. A toolbar at the top left holds what finds trails: the list
 * of trails (with its name), the search and the filters. One column of equal 48 px buttons on the
 * right edge holds what is on the map: layers (3D) and legend, then, grouped below, zoom, north
 * and my location. On phones the column starts at 76 px, under the floating header menu. The
 * search bar is a panel that opens from its button (top of the map; on phones over the whole
 * width, from 768 px right of the toolbar and the list). The attribution and the scale
 * sit at the top-left on phones and bottom-right from 768 px. From 768 px the list is a 384 px
 * panel on the left (`EXPLORE_PANEL_OFFSET`), under the top bar; the rest moves to its right.
 *
 * Only one panel of the button column is open at a time (#722): opening the search bar, the
 * filters or the legend closes the other two, and Escape or a click outside closes the open one.
 * On phones the list also steps aside for the search bar. Stacking order: map < map buttons and
 * cards (z-10) < search bar and side panels (z-20) < compare bar (z-30) < legend and bottom
 * navigation (z-40).
 */
export function ExplorePage() {
  const t = useTranslations('explore');
  const tf = useTranslations('explore-filters');
  const tone = useGlassTone();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { filters, reset, activeCount } = useTrailFilters();
  const trails = useTrails();
  const desktop = useMediaQuery('(min-width: 768px)', true);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [hasQuery, setHasQuery] = useState(false);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const searchPanelRef = useRef<HTMLDivElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  // Escape closes the search bar or the legend; the list (non-modal) must not close with it.
  const escapeForPanel = useRef(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>(50);
  const [clamped, setClamped] = useState(false);

  // Marks <html> while Explore is open; `trail-compare/compare-bar.css` (#702) depends on it.
  useEffect(() => {
    document.documentElement.classList.add('explore-chrome');
    return () => document.documentElement.classList.remove('explore-chrome');
  }, []);

  // Opening one panel of the button column closes the others (#722).
  const openSearch = () => {
    setLegendOpen(false);
    setFiltersOpen(false);
    setSearchOpen(true);
  };
  const closeSearch = useCallback((restoreFocus: boolean) => {
    setSearchOpen(false);
    if (restoreFocus) searchButtonRef.current?.focus();
  }, []);
  const openFilters = () => {
    setSearchOpen(false);
    setLegendOpen(false);
    setFiltersOpen(true);
  };
  const changeLegend = (open: boolean) => {
    setLegendOpen(open);
    if (open) {
      setSearchOpen(false);
      setFiltersOpen(false);
    }
  };
  // On phones a trail's short summary sits at the top: the list steps down to its smallest height.
  const onPreviewChange = useCallback(
    (open: boolean) => {
      if (open && !desktop) setSnap(25);
    },
    [desktop],
  );

  // The search bar: focus on open; Escape (after the suggestions) and a click outside close it.
  useEffect(() => {
    if (!searchOpen) return;
    searchPanelRef.current?.querySelector('input')?.focus();
    // The open list (a Radix layer) also marks Escape as handled, so `defaultPrevented` cannot
    // tell whether the suggestions took it: look at them before anyone handles the key.
    let suggestionsOpen = false;
    const noteSuggestions = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      suggestionsOpen = Boolean(
        searchPanelRef.current?.querySelector('[role="combobox"][aria-expanded="true"]'),
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !suggestionsOpen) closeSearch(true);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (searchPanelRef.current?.contains(target) || searchButtonRef.current?.contains(target)) {
        return;
      }
      closeSearch(false);
    };
    window.addEventListener('keydown', noteSuggestions, true);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', noteSuggestions, true);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [searchOpen, closeSearch]);

  // While the search bar or the legend is open, Escape is theirs: the list keeps its place.
  useEffect(() => {
    if (!searchOpen && !legendOpen) return;
    const markEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      escapeForPanel.current = true;
      setTimeout(() => {
        escapeForPanel.current = false;
      }, 0);
    };
    window.addEventListener('keydown', markEscape, true);
    return () => window.removeEventListener('keydown', markEscape, true);
  }, [searchOpen, legendOpen]);

  // The list steps aside while the filters are open (same place) and, on phones, while the search
  // bar is (it would cover the suggestions).
  const sheetVisible = sheetOpen && !filtersOpen && (desktop || !searchOpen);

  const searchArea = useCallback(
    (bbox: Bbox, wasClamped: boolean) => {
      const next = new URLSearchParams(searchParams.toString());
      next.set('bbox', formatBbox(bbox));
      next.delete('cursor');
      setClamped(wasClamped);
      router.replace(`${pathname}?${next.toString()}${window.location.hash}`, { scroll: false });
      // The results of the area go straight to the list.
      setFiltersOpen(false);
      setSheetOpen(true);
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

  const toggleList = () => {
    if (sheetOpen && !filtersOpen) {
      setSheetOpen(false);
      return;
    }
    setFiltersOpen(false);
    setSheetOpen(true);
  };
  const listShown = sheetOpen && !filtersOpen;

  return (
    <div className="fixed inset-x-0 top-0 bottom-0 z-0 overflow-hidden md:top-14">
      <h1 className="sr-only">{t('title')}</h1>
      <MapView
        syncUrl
        glass
        controls={
          <LayerChoicesProvider>
            <MapLayers icon />
            <TerrainToggle glass />
            <LegendButton open={legendOpen} onOpenChange={changeLegend} />
            <FullscreenButton />
          </LayerChoicesProvider>
        }
        controlsClassName="absolute top-[76px] right-3 md:top-3"
        infoClassName="absolute top-[72px] left-3 md:top-auto md:right-4 md:bottom-4 md:left-auto md:items-end"
      >
        <div
          role="toolbar"
          aria-label={t('toolbar')}
          className="absolute top-3 left-3 z-10 flex items-center rounded-control bg-surface text-text shadow-raised"
        >
          <MapButton
            buttonRef={searchButtonRef}
            label={hasQuery && !searchOpen ? t('search.active') : t('search.open')}
            pressed={searchOpen}
            badge={hasQuery && !searchOpen ? <Badge /> : null}
            onClick={() => (searchOpen ? closeSearch(true) : openSearch())}
          >
            <SearchIcon />
          </MapButton>
          <button
            type="button"
            aria-pressed={listShown}
            aria-label={t('list.title')}
            title={t('sheet.show')}
            onClick={toggleList}
            className={`mt-press inline-flex h-12 min-w-12 items-center justify-center gap-2 rounded-control px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${listShown ? 'bg-brand text-on-brand' : 'hover:bg-surface-muted'}`}
          >
            <ListIcon />
            <span className="hidden min-[400px]:inline">{t('list.title')}</span>
          </button>
          <MapButton
            buttonRef={filtersButtonRef}
            label={
              activeCount > 0 ? `${tf('open')}: ${tf('activeCount', { count: activeCount })}` : tf('open')
            }
            pressed={filtersOpen}
            badge={activeCount > 0 ? <Badge>{activeCount}</Badge> : null}
            onClick={() => (filtersOpen ? setFiltersOpen(false) : openFilters())}
          >
            <FiltersIcon />
          </MapButton>
        </div>
        <ExploreMap
          trails={trails.items}
          highlightedId={highlightedId}
          bbox={searchParams.get('bbox')}
          frameKey={filters.areaId}
          onSearchArea={searchArea}
          hideSearchArea={searchOpen}
          leftPanelOpen={sheetVisible || filtersOpen}
          onPreviewChange={onPreviewChange}
        />
      </MapView>
      {/* The search bar, opened from the button of the column. It stays mounted so the typed text
          is kept when it closes; the button then shows that a search is active. */}
      <div
        ref={searchPanelRef}
        role="search"
        aria-label={t('toolbar')}
        onInput={(event) => setHasQuery((event.target as HTMLInputElement).value.trim() !== '')}
        className={`${searchOpen ? 'flex' : 'hidden'} absolute top-3 right-[76px] left-3 z-20 flex-col gap-2 rounded-control bg-surface p-2 text-text shadow-raised xl:max-w-2xl ${EXPLORE_PANEL_OFFSET}`}
      >
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchBox glass />
          </div>
          <button
            type="button"
            aria-label={t('search.close')}
            title={t('search.close')}
            onClick={() => closeSearch(true)}
            className="mt-press inline-flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="-mx-2 overflow-x-auto px-2 [scrollbar-width:none]">
          <QuickEffortFilters />
        </div>
      </div>
      <Sheet
        variant="glass"
        tone={tone}
        title={t('sheet.title')}
        open={sheetVisible}
        onOpenChange={(open) => {
          if (!open && escapeForPanel.current) return;
          setSheetOpen(open);
        }}
        snap={snap}
        onSnapChange={setSnap}
        expandLabel={t('sheet.expand')}
        collapseLabel={t('sheet.collapse')}
        closeLabel={t('sheet.close')}
        placementClassName={LIST_PLACEMENT}
      >
        <div className="pt-2">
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
      <SheetPlacementProvider value={EXPLORE_SHEET_PLACEMENT}>
        <FiltersPanel
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          triggerRef={filtersButtonRef}
        />
      </SheetPlacementProvider>
    </div>
  );
}

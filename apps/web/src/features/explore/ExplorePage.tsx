'use client';

import { Input, Sheet, type SheetSnap } from '@montaro/ui';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { useGlassTone } from '@/components/glass';
import { usePathname, useRouter } from '@/i18n/navigation';

import { FiltersPanel, SortSelect } from '../explore-filters/FiltersPanel';
import { applyFilters, EMPTY_FILTERS } from '../explore-filters/filters';
import { useTrailFilters } from '../explore-filters/useTrailFilters';
import { MapView } from '../map';
import { FullscreenButton, useIsFullscreen } from '../map/MapControls';
import { LayerChoicesProvider, MapLayers } from '../map-layers';
import { TerrainToggle } from '../map-terrain';
import { CompareBar } from '../trail-compare/CompareBar';
import { type Bbox, formatBbox, MAX_QUERY, MIN_QUERY } from './api';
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

// Where the list card sits on Explore (#696, #703, #728): on a phone above the bottom bar (69 px)
// and clear of the map's button column (12 + 48 + 12 px); from 768 px below the fixed top bar
// (56 px) and the left toolbar (12 + 48 + 12 px). The filters live in this same card (#1174).
const LIST_PLACEMENT =
  'bottom-[calc(69px_+_env(safe-area-inset-bottom))] max-h-[calc(100dvh_-_69px_-_env(safe-area-inset-bottom)_-_76px)] right-[72px] md:top-[128px] md:bottom-3 md:max-h-none';

const DEBOUNCE_MS = 300;

/**
 * The text search of the trail list (#1091): a field at the top of the list panel. What is typed
 * goes to `q` in the URL (after a short pause), and the list filters on it with the other filters.
 * A text shorter than the API minimum is not sent.
 */
function PanelSearch() {
  const t = useTranslations('explore');
  const tone = useGlassTone();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const urlText = searchParams.get('q') ?? '';
  const [text, setText] = useState(urlText);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastWritten = useRef(urlText);

  // A change of `q` that did not come from here (a link, back/forward) updates the field.
  useEffect(() => {
    if (urlText !== lastWritten.current) {
      lastWritten.current = urlText;
      setText(urlText);
    }
  }, [urlText]);

  // After a pause the typed text goes to the URL; the other parameters are read fresh.
  useEffect(() => {
    const typed = text.trim().slice(0, MAX_QUERY);
    const wanted = typed.length >= MIN_QUERY ? typed : '';
    if (wanted === lastWritten.current) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(window.location.search);
      if (wanted) next.set('q', wanted);
      else next.delete('q');
      next.delete('cursor');
      lastWritten.current = wanted;
      const query = next.toString();
      router.replace(`${pathname}${query ? `?${query}` : ''}${window.location.hash}`, {
        scroll: false,
      });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, pathname, router]);

  const clearButton =
    text !== '' ? (
      <button
        type="button"
        aria-label={t('panelSearch.clear')}
        onClick={() => {
          setText('');
          inputRef.current?.focus();
        }}
        className="mt-ease flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand"
      >
        <span aria-hidden="true">✕</span>
      </button>
    ) : null;

  return (
    <Input
      ref={inputRef}
      variant="search"
      tone={tone}
      label={t('panelSearch.label')}
      className="h-11 bg-surface-muted pr-0 pl-3 shadow-none"
      endAdornment={clearButton}
      autoComplete="off"
      placeholder={t('panelSearch.placeholder')}
      value={text}
      maxLength={MAX_QUERY}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault();
      }}
    />
  );
}

/**
 * The Explore page: the map fills the screen, and the map buttons, the list and the navigation
 * float over it on opaque panels (no glass since #604). Everything stays on the URL.
 *
 * Layout (#696, #728, #1091), 12 px margin. A toolbar at the top left holds the button of the list
 * of trails. The list panel holds what finds trails, in order: the search field (`q` in the URL,
 * filters the list live) with the button of the filters on the same row, the sort, then the
 * list. One column of equal 48 px buttons on the right edge holds what is on the map: layers,
 * legend, 3D and full screen; then zoom with the whole country; then north and my location. On
 * phones the column starts at 76 px, under the floating header menu. The attribution and the
 * scale sit at the top-left on phones and bottom-right from 768 px. From 768 px the list is a
 * 384 px panel on the left, under the top bar; the rest moves to its right.
 *
 * The filters live in the same card as the list (#1174) and show in the place of the list, under
 * the search field; the filters button toggles them and Escape closes them. The sort sits under
 * the search field too, outside the filters.
 * Stacking order: map < map buttons and cards (z-10) < side panels (z-20) < compare bar (z-30)
 * < legend and bottom navigation (z-40).
 */
export function ExplorePage() {
  const t = useTranslations('explore');
  const tf = useTranslations('explore-filters');
  const tone = useGlassTone();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { filters, activeCount, reset: resetFilters } = useTrailFilters();
  const trails = useTrails();
  const desktop = useMediaQuery('(min-width: 768px)', true);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>(50);
  const [clamped, setClamped] = useState(false);

  // Marks <html> while Explore is open; `trail-compare/compare-bar.css` (#702) depends on it.
  useEffect(() => {
    document.documentElement.classList.add('explore-chrome');
    return () => document.documentElement.classList.remove('explore-chrome');
  }, []);

  // The filters open in the place of the list, in the same card (#1174).
  const toggleFilters = () => setFiltersOpen((open) => !open);
  // On phones a trail's short summary sits at the top: the list steps down to its smallest height.
  const onPreviewChange = useCallback(
    (open: boolean) => {
      if (open && !desktop) setSnap(25);
    },
    [desktop],
  );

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

  // Empty list: clear the filters and the text search.
  const resetAll = useCallback(() => {
    const next = applyFilters(new URLSearchParams(searchParams.toString()), EMPTY_FILTERS);
    next.delete('q');
    const query = next.toString();
    router.replace(`${pathname}${query ? `?${query}` : ''}${window.location.hash}`, {
      scroll: false,
    });
  }, [pathname, router, searchParams]);

  const toggleList = () => {
    setFiltersOpen(false);
    setSheetOpen((open) => !open);
  };
  const listShown = sheetOpen;
  // On the full screen the map has no toolbar, like the trail map (#1458).
  const fullscreen = useIsFullscreen();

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
            <FullscreenButton />
          </LayerChoicesProvider>
        }
        controlsClassName="absolute top-[76px] right-3 md:top-3"
        infoClassName="absolute top-[72px] left-3 md:top-auto md:right-4 md:bottom-4 md:left-auto md:items-end"
      >
        {fullscreen ? null : (
          <div
            role="toolbar"
            aria-label={t('toolbar')}
            className="absolute top-3 left-3 z-10 flex items-center rounded-control bg-surface text-text shadow-raised"
          >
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
          </div>
        )}
        <ExploreMap
          trails={trails.items}
          highlightedId={highlightedId}
          bbox={searchParams.get('bbox')}
          frameKey={filters.areaId}
          onSearchArea={searchArea}
          leftPanelOpen={sheetOpen}
          onPreviewChange={onPreviewChange}
        />
      </MapView>
      <Sheet
        variant="glass"
        tone={tone}
        title={filtersOpen ? tf('title') : t('sheet.title')}
        open={sheetOpen}
        onOpenChange={(open) => {
          // Escape and the close button first shut the filters, then the card.
          if (!open && filtersOpen) {
            setFiltersOpen(false);
            filtersButtonRef.current?.focus();
          } else setSheetOpen(open);
        }}
        snap={snap}
        onSnapChange={setSnap}
        expandLabel={t('sheet.expand')}
        collapseLabel={t('sheet.collapse')}
        closeLabel={t('sheet.close')}
        placementClassName={LIST_PLACEMENT}
      >
        <div className="pt-2">
          <div role="search" aria-label={t('panelSearch.group')} className="mb-3 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <PanelSearch />
              </div>
              <SortSelect />
              <MapButton
                buttonRef={filtersButtonRef}
                label={
                  activeCount > 0
                    ? `${tf('open')}: ${tf('activeCount', { count: activeCount })}`
                    : tf('open')
                }
                pressed={filtersOpen}
                badge={activeCount > 0 ? <Badge>{activeCount}</Badge> : null}
                onClick={toggleFilters}
              >
                <FiltersIcon />
              </MapButton>
              {activeCount > 0 ? (
                <MapButton label={t('empty.reset')} onClick={resetFilters}>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </MapButton>
              ) : null}
            </div>
          </div>
          {filtersOpen ? (
            <FiltersPanel
              onClose={() => {
                setFiltersOpen(false);
                filtersButtonRef.current?.focus();
              }}
            />
          ) : (
            <>
              {clamped ? (
                <p role="status" className="mb-2 text-sm">
                  {t('searchAreaClamped')}
                </p>
              ) : null}
              <AreaStep
                areaId={filters.areaId}
                hasBbox={searchParams.has('bbox')}
                onPick={pickArea}
              >
                <TrailList
                  trails={trails}
                  highlightedId={highlightedId}
                  onHighlight={setHighlightedId}
                  onReset={resetAll}
                  glass
                />
              </AreaStep>
            </>
          )}
        </div>
      </Sheet>
      <CompareBar />
    </div>
  );
}

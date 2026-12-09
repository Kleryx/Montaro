'use client';

import type { GlassTone } from '@montaro/ui';

import { useMapTheme } from '@/features/map/preferences';

/**
 * The tone for controls over the map. Since #604 the surfaces are opaque in every theme, so the
 * tone no longer changes the colours; it stays so the @montaro/ui components keep their API.
 */
export function useGlassTone(): GlassTone {
  return useMapTheme() === 'dark' ? 'onDark' : 'onLight';
}

/** Opaque floating-surface classes for elements that are not components of @montaro/ui. */
export function glassToneClass(tone: GlassTone): string {
  if (tone === 'onLight') return 'mt-glass mt-glass-on-light';
  if (tone === 'onDark') return 'mt-glass mt-glass-on-dark';
  return 'mt-glass';
}

/**
 * Where the floating explore chrome sits, shared by the page, the header and the navigation.
 * From 768 px the trail list is a 384 px panel at 12 px from the left edge, so the rest
 * starts at 12 + 384 + 12 = 408 px.
 */
export const EXPLORE_PANEL_OFFSET = 'md:left-[408px]';

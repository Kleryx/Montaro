'use client';

import type { GlassTone } from '@montaro/ui';

import { useMapTheme } from '@/features/map/preferences';

/**
 * The glass tone for controls over the map: the light map is bright, so the text on the glass is
 * dark (`onLight`); the dark map is dark, so it is light (`onDark`). The Sun theme and
 * `prefers-reduced-transparency` turn the glass opaque anyway (see @montaro/tokens).
 */
export function useGlassTone(): GlassTone {
  return useMapTheme() === 'dark' ? 'onDark' : 'onLight';
}

/** Glass classes for elements that are not components of @montaro/ui (e.g. a `<nav>`). */
export function glassToneClass(tone: GlassTone): string {
  if (tone === 'onLight') return 'mt-glass mt-glass-on-light';
  if (tone === 'onDark') return 'mt-glass mt-glass-on-dark';
  return 'mt-glass';
}

/**
 * Where the floating explore chrome sits, shared by the page, the header and the navigation.
 * From 768 px the trail list is a 384 px glass panel at 12 px from the left edge, so the rest
 * starts at 12 + 384 + 12 = 408 px.
 */
export const EXPLORE_PANEL_OFFSET = 'md:left-[408px]';

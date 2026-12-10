import { dark } from './dark';
import { light } from './light';
import type { MapPalette } from './palette';
import { sun } from './sun';
import { winter } from './winter';

export { MARKING_COLORS } from './palette';
export type { MapPalette } from './palette';
export { dark, light, sun, winter };

/** `winter` is a map style (#712), chosen in the layers panel, not an app theme. */
export const MAP_THEMES = ['light', 'dark', 'sun', 'winter'] as const;
export type MapTheme = (typeof MAP_THEMES)[number];

const PALETTES: Record<MapTheme, MapPalette> = { light, dark, sun, winter };

export function paletteFor(theme: MapTheme): MapPalette {
  return PALETTES[theme];
}

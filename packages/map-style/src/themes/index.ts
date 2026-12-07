import { dark } from './dark';
import { light } from './light';
import type { MapPalette } from './palette';
import { sun } from './sun';

export { MARKING_COLORS } from './palette';
export type { MapPalette } from './palette';
export { dark, light, sun };

export const MAP_THEMES = ['light', 'dark', 'sun'] as const;
export type MapTheme = (typeof MAP_THEMES)[number];

const PALETTES: Record<MapTheme, MapPalette> = { light, dark, sun };

export function paletteFor(theme: MapTheme): MapPalette {
  return PALETTES[theme];
}

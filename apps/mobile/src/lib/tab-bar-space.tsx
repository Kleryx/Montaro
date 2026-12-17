import { createContext, useContext } from 'react';

/** The floating menu's height and its gap above the screen's bottom edge (safe area added). */
export const FLOATING_BAR_HEIGHT = 64;
export const FLOATING_BAR_GAP = 10;

/**
 * How much of a tab screen's bottom the floating menu covers. The screens run under the menu, so
 * lists pad their end and bottom controls sit above it by this much. Outside the tabs it is 0.
 */
export const TabBarSpaceContext = createContext(0);

export function useTabBarSpace(): number {
  return useContext(TabBarSpaceContext);
}

/** `#rrggbb` with an opacity, for the menu that lets the screen show through. */
export function withAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) return hex;
  const value = Number.parseInt(match[1], 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
}

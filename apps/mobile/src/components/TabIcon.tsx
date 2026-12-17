import type { ReactNode } from 'react';
import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export type TabIconName = 'map' | 'explore' | 'activity' | 'safety' | 'profile';

/**
 * The tab icons, drawn like the web's (`apps/web/src/components/nav-items.tsx`): 24 px line icons,
 * 2 px stroke, round ends (#1315). Map and explore are the web's own; the others in the same style
 * (the web's "saved" bookmark, a record dot, the account figure).
 */
/** Each icon as its paths; `closed` paths can be filled (the chosen tab's tint). */
export type TabShape = { d: string; closed?: boolean };
export const TAB_SHAPES: Record<TabIconName, readonly TabShape[]> = {
  map: [
    { d: 'M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z', closed: true },
    { d: 'M9 4v13.5M15 6.5V20' },
  ],
  explore: [{ d: 'M3 20 9 8l4 7 3-5 5 10z', closed: true }],
  // The web's "Activitatea mea" (a pulse line) and "Siguranță" (a shield).
  activity: [{ d: 'M3 12h4l3-8 4 16 3-8h4' }],
  safety: [{ d: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z', closed: true }],
  profile: [
    { d: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z', closed: true },
    { d: 'M4 21a8 8 0 0 1 16 0' },
  ],
};

export function TabIcon({ name, color }: { name: TabIconName; color: ColorValue }): ReactNode {
  return (
    <Svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
    >
      {TAB_SHAPES[name].map((shape) => (
        <Path key={shape.d} d={shape.d} />
      ))}
    </Svg>
  );
}

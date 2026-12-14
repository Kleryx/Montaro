import type { ReactNode } from 'react';

/** Categories of the pick lists on /gear, in display order. */
export const PICKER_CATEGORIES = [
  'footwear',
  'clothing',
  'navigation',
  'safety',
  'water_food',
  'sleep',
] as const;
export type PickerCategory = (typeof PICKER_CATEGORIES)[number];

/** Every key is translated at `gear.catalog.items.<key>`. */
export const CATALOG: Record<PickerCategory, readonly string[]> = {
  footwear: ['hiking_boots', 'trail_shoes', 'hiking_socks', 'gaiters', 'microspikes', 'camp_sandals'],
  clothing: [
    'base_layer',
    'warm_layer',
    'rain_jacket',
    'hiking_pants',
    'hat',
    'sun_hat',
    'gloves',
    'neck_buff',
    'sunglasses',
    'backpack_rain_cover',
  ],
  navigation: ['offline_map', 'paper_map', 'compass', 'phone', 'power_bank', 'gps_watch', 'headlamp'],
  safety: [
    'first_aid',
    'emergency_blanket',
    'whistle',
    'sun_protection',
    'insect_repellent',
    'trekking_poles',
  ],
  water_food: ['water_bottle', 'water_filter', 'thermos', 'snacks', 'lunch', 'cup', 'cooking_stove'],
  sleep: ['tent', 'tarp', 'sleeping_bag', 'sleeping_mat', 'bag_liner', 'camp_pillow'],
};

/** Inventory category → the icon of its picker group. */
export const INVENTORY_ICON: Record<string, string> = {
  clothing: 'rain_jacket',
  shelter: 'tent',
  navigation: 'compass',
  safety: 'first_aid',
  food_water: 'water_bottle',
  other: 'backpack',
};

const JACKET = 'M9 3h6l5 4-2 4-2-1v11H8V10l-2 1-2-4z';

/** One small line drawing per item, drawn for Montaro. An unknown key gets a backpack. */
const PATHS: Record<string, ReactNode> = {
  backpack: (
    <>
      <path d="M6 9a6 6 0 0 1 12 0v11H6z" />
      <path d="M9 4h6M9 14h6v6" />
    </>
  ),
  hiking_boots: <path d="M6 3h6v8l7 3v5H5V3zM6 8h6M5 16h14" />,
  trail_shoes: <path d="M3 17v-4l5-1 3-4 3 3 6 2v4zM3 17h18M9 12l2 2" />,
  hiking_socks: <path d="M8 3h8v9l3 4a3 3 0 0 1-3 5H9a3 3 0 0 1-3-3V3zM8 7h8" />,
  gaiters: <path d="M8 3h8v12l3 4v2H6v-4l2-2zM8 8h8M8 12h8" />,
  microspikes: (
    <>
      <path d="M4 14h16v3H4z" />
      <path d="M6 17l-1 3M10 17l-1 3M14 17l1 3M18 17l1 3M7 14l2-5h6l2 5" />
    </>
  ),
  camp_sandals: <path d="M3 17c0-3 3-5 7-5l4-6 3 2-2 4 5 2v3zM8 12l-1 5M11 12l-1 5" />,
  base_layer: <path d="M8 3h8l5 5-2 3-3-1v11H8V10l-3 1-2-3z" />,
  warm_layer: <path d={JACKET} />,
  rain_jacket: <path d={`${JACKET}M12 3v18`} />,
  hiking_pants: <path d="M7 3h10l1 18h-5l-1-10-1 10H6zM7 7h10" />,
  hat: (
    <>
      <path d="M5 13a7 7 0 0 1 14 0z" />
      <path d="M4 13h16v3H4zM12 4v2" />
    </>
  ),
  sun_hat: (
    <>
      <path d="M7 12a5 6 0 0 1 10 0" />
      <path d="M2 14c0-2 5-2 10-2s10 0 10 2-5 3-10 3-10-1-10-3z" />
    </>
  ),
  gloves: <path d="M8 21v-5l-3-4 2-1 2 2V4h2v7V3h2v8V4h2v8V6h2v10l-2 5z" />,
  neck_buff: (
    <>
      <ellipse cx="12" cy="8" rx="7" ry="3" />
      <path d="M5 8v8c0 2 3 3 7 3s7-1 7-3V8M5 12c0 2 3 3 7 3s7-1 7-3" />
    </>
  ),
  sunglasses: (
    <>
      <circle cx="7" cy="14" r="4" />
      <circle cx="17" cy="14" r="4" />
      <path d="M11 13h2M3 13l2-6M21 13l-2-6" />
    </>
  ),
  backpack_rain_cover: (
    <>
      <path d="M5 14a7 8 0 0 1 14 0z" />
      <path d="M8 18l-1 3M12 18v3M16 18l1 3M12 3v2M7 4l1 2M17 4l-1 2" />
    </>
  ),
  offline_map: <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />,
  paper_map: (
    <>
      <path d="M4 4h16v16H4z" />
      <path d="M4 10h16M10 4v16M14 14l3-3M7 16h.01" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5z" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  power_bank: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="2" />
      <path d="M13 7l-3 5h4l-3 5" />
    </>
  ),
  gps_watch: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="3" />
      <path d="M9 7l1-4h4l1 4M9 17l1 4h4l1-4M12 10v2l1.5 1" />
    </>
  ),
  headlamp: (
    <>
      <path d="M3 12a9 4 0 0 0 18 0" />
      <rect x="9" y="8" width="6" height="6" rx="1.5" />
      <path d="M17 6l3-2M17 11h4M7 6 4 4" />
    </>
  ),
  first_aid: (
    <>
      <rect x="3" y="6" width="18" height="14" rx="2" />
      <path d="M9 6V4h6v2M12 10v6M9 13h6" />
    </>
  ),
  emergency_blanket: <path d="M4 4h16v16H4zM4 12l8-8M4 20 20 4M12 20l8-8" />,
  whistle: (
    <>
      <circle cx="9" cy="14" r="5" />
      <path d="M12 10h9v4h-5M9 14h.01" />
    </>
  ),
  sun_protection: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
    </>
  ),
  insect_repellent: (
    <>
      <rect x="8" y="8" width="8" height="13" rx="2" />
      <path d="M10 8V5h4v3M12 12v5M10 14h4" />
    </>
  ),
  trekking_poles: <path d="M7 3l3 18M17 3l-3 18M5 5h4M15 5h4" />,
  water_bottle: (
    <>
      <path d="M10 2h4v3l2 3v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8l2-3z" />
      <path d="M8 12h8" />
    </>
  ),
  water_filter: (
    <>
      <path d="M7 3h10l-2 8v8a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-8z" />
      <path d="M8.5 7h7" />
    </>
  ),
  thermos: (
    <>
      <rect x="8" y="5" width="8" height="16" rx="2" />
      <path d="M9 5V3h6v2M8 10h8" />
    </>
  ),
  snacks: (
    <>
      <path d="M5 8h14l-1.5 12h-11z" />
      <path d="M8 8a4 4 0 0 1 8 0" />
    </>
  ),
  lunch: (
    <>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M9 8V5h6v3M3 13h18M11 13v2h2v-2" />
    </>
  ),
  cup: <path d="M5 6h12v9a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM17 8h2a2 2 0 0 1 0 5h-2" />,
  cooking_stove: (
    <>
      <path d="M5 18h14M7 18v3M17 18v3M6 14h12l-1 4H7z" />
      <path d="M10 11c0-2 2-2 2-4M14 11c0-2 2-2 2-4" />
    </>
  ),
  tent: <path d="M2 20 12 4l10 16zM12 4v16M9 20l3-6 3 6" />,
  tarp: <path d="M3 8l9-4 9 4-3 12H6zM3 8l6 4 3-8M21 8l-6 4-3-8" />,
  sleeping_bag: (
    <>
      <path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M5 8h14M5 13h14M12 3v18" />
    </>
  ),
  sleeping_mat: (
    <>
      <rect x="3" y="9" width="18" height="6" rx="1" />
      <path d="M7 9v6M11 9v6M15 9v6M19 9v6" />
    </>
  ),
  bag_liner: <path d="M8 3h8l2 4v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7zM6 7h12M10 11h4" />,
  camp_pillow: <path d="M4 8c4-2 12-2 16 0l-1 8c-4 2-10 2-14 0zM9 10c2 1 4 1 6 0" />,
};

export function GearItemIcon({ itemKey, size = 24 }: { itemKey: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {PATHS[itemKey] ?? PATHS.backpack}
    </svg>
  );
}

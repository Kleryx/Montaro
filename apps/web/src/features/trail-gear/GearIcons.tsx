import type { ReactNode } from 'react';

/** One small line drawing per gear item; an unknown item gets a backpack. */
const PATHS: Record<string, ReactNode> = {
  water: <path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" />,
  dog_water: <path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" />,
  water_filter: (
    <>
      <path d="M7 3h10l-2 8v8a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-8z" />
      <path d="M8.5 7h7" />
    </>
  ),
  headlamp: (
    <>
      <path d="M3 12a9 4 0 0 0 18 0" />
      <rect x="9" y="8" width="6" height="6" rx="1.5" />
      <path d="M17 6l3-2M17 11h4M7 6 4 4" />
    </>
  ),
  rain_jacket: <path d="M9 3h6l5 4-2 4-2-1v11H8V10l-2 1-2-4zM12 3v18" />,
  warm_layer: <path d="M9 3h6l5 4-2 4-2-1v11H8V10l-2 1-2-4z" />,
  hat_gloves: (
    <>
      <path d="M5 13a7 7 0 0 1 14 0z" />
      <path d="M4 13h16v3H4zM12 4v2" />
    </>
  ),
  first_aid: (
    <>
      <rect x="3" y="6" width="18" height="14" rx="2" />
      <path d="M9 6V4h6v2M12 10v6M9 13h6" />
    </>
  ),
  emergency_blanket: <path d="M4 4h16v16H4zM4 12l8-8M4 20 20 4M12 20l8-8" />,
  power_bank: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="2" />
      <path d="M13 7l-3 5h4l-3 5" />
    </>
  ),
  offline_map: <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />,
  sun_protection: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
    </>
  ),
  trekking_poles: <path d="M7 3l3 18M17 3l-3 18M5 5h4M15 5h4" />,
  microspikes: (
    <>
      <path d="M4 14h16v3H4z" />
      <path d="M6 17l-1 3M10 17l-1 3M14 17l1 3M18 17l1 3M7 14l2-5h6l2 5" />
    </>
  ),
  kids_spare_clothes: <path d="M9 4h6l4 3-2 3-2-1v10H9V9l-2 1-2-3z" />,
  child_carrier: (
    <>
      <circle cx="12" cy="5" r="2" />
      <path d="M7 9h10l-1 8H8zM9 17l-1 4M15 17l1 4" />
    </>
  ),
  snacks: (
    <>
      <path d="M5 8h14l-1.5 12h-11z" />
      <path d="M8 8a4 4 0 0 1 8 0" />
    </>
  ),
  leash: (
    <>
      <circle cx="6" cy="18" r="3" />
      <path d="M8 16 18 6M15 4h5v5" />
    </>
  ),
  via_ferrata_set: (
    <>
      <path d="M8 3a4 4 0 0 1 4 4v10a4 4 0 0 1-8 0V7a4 4 0 0 1 4-4z" />
      <path d="M12 9h4a4 4 0 0 1 0 8h-4" />
    </>
  ),
  helmet: (
    <>
      <path d="M4 15a8 8 0 0 1 16 0z" />
      <path d="M3 15h18v2H3zM12 7v8" />
    </>
  ),
  bear_spray: (
    <>
      <rect x="8" y="7" width="8" height="14" rx="2" />
      <path d="M10 7V4h4v3M16 5h3M17 3l2-1M17 7l2 1" />
    </>
  ),
  whistle: (
    <>
      <circle cx="9" cy="14" r="5" />
      <path d="M12 10h9v4h-5M9 14h.01" />
    </>
  ),
  gaiters: <path d="M8 3h8v12l3 4v2H6v-4l2-2zM8 8h8M8 12h8" />,
  cooking_stove: (
    <>
      <path d="M5 18h14M7 18v3M17 18v3M6 14h12l-1 4H7z" />
      <path d="M10 11c0-2 2-2 2-4M14 11c0-2 2-2 2-4" />
    </>
  ),
  insect_repellent: (
    <>
      <rect x="8" y="8" width="8" height="13" rx="2" />
      <path d="M10 8V5h4v3M12 12v5M10 14h4" />
    </>
  ),
};

const BACKPACK = (
  <>
    <path d="M6 9a6 6 0 0 1 12 0v11H6z" />
    <path d="M9 4h6M9 14h6v6" />
  </>
);

export function GearIcon({ itemKey }: { itemKey: string }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {PATHS[itemKey] ?? BACKPACK}
    </svg>
  );
}

// Copies of packages/map-style/sprites/svg/poi-<category>.svg (the sprite contract of #73).
// `__tests__/poiIcons.test.ts` fails when a copy differs from its file, so they cannot drift apart.

export const POI_ICON_SVG: Record<string, string> = {
  peak: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2.5 19L10 6l3.5 6 2-3 6 10z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M8 10l2 1.5 2-1.5" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  saddle:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2.5 19L8 8l4 6 4-6 5.5 11z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  alpine_hut:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9H3z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M10 20v-6h4v6M12 4V2" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  wilderness_hut:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M4 10h16v10H4z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M10 20v-5h4v5M3 10l9-5 9 5" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  shelter:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2.5 10L12 4l9.5 6z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M5 10v10M19 10v10" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  camp_site:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2.5 20L12 4l9.5 16z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M12 20l-3-6h6z" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  spring:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M12 3C8 8 6 11 6 14a6 6 0 0 0 12 0c0-3-2-6-6-11z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M9 15c1 1 2 1 3 0s2-1 3 0" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  drinking_water:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M12 6.5c-2.5 3-3.5 4.5-3.5 6a3.5 3.5 0 0 0 7 0c0-1.5-1-3-3.5-6z" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  viewpoint:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  waterfall:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 5h18M6 5v14M12 5v14M18 5v14" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M3 19h18" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  cave_entrance:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2.5 20v-8a9.5 9 0 0 1 19 0v8z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M8 20v-5a4 4 0 0 1 8 0v5" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  lake: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9.5" ry="6.5" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M7 11c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0M8 14c1.2-.9 2.4-.9 3.6 0" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  parking:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M9 18V7h4a3.2 3.2 0 0 1 0 6.4H9" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  train_station:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="14" rx="3" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M5 11h14M8 21l2-4M16 21l-2-4" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="9" cy="14" r=".6" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="15" cy="14" r=".6" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  bus_stop:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="14" rx="3" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M3 11h18M7 18v2M17 18v2" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="7.5" cy="14.5" r=".6" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="16.5" cy="14.5" r=".6" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  mountain_rescue:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M12 6.5v11M6.5 12h11" stroke="#101915" stroke-width="3" stroke-linecap="butt"/></svg>',
  picnic_site:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 9h18v3H3z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M6 12l-2 8M18 12l2 8M12 12v8" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  information:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M12 11v6" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1" fill="#101915"/></svg>',
  guidepost:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M11 3h2v18h-2z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M13 6h7l2 2-2 2h-7zM11 12H4l-2 2 2 2h7z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  place:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.500 12 21 12 21z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  climbing_crag:
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 20L5 8l4-4 3 3 4-3 5 5 1 11z" fill="#FFFFFF" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M9 20v-6l3-2 3 3v5" fill="none" stroke="#101915" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
};

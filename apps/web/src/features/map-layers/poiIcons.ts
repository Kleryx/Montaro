// Copies of packages/map-style/sprites/svg/poi-<category>.svg (the sprite contract of #73).
// `__tests__/poiIcons.test.ts` fails when a copy differs from its file, so they cannot drift apart.
// Plain coloured symbols, no disc and no white outline since #1064.

export const POI_ICON_SVG: Record<string, string> = {
  peak:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#8B5A2B" stroke="#8B5A2B" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M1.5 21 10 4.5l3.8 6.5 2.2-3.2 6.5 13.2z"/></g></svg>',
  saddle:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#26332B" stroke="#26332B" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M1.5 21 7 6.5l5 8.5 5-8.5 5.5 14.5z"/></g></svg>',
  alpine_hut:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#C93A1B" stroke="#111111" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M12 2 22.5 11v11h-21V11zM9.5 22v-7h5v7z"/><path d="M16 2.5h3.5v6H16z"/></g></svg>',
  wilderness_hut:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#EE7A22" stroke="#111111" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M12 3 22.5 11.5H20V21H4v-9.5H1.5zM10 21v-5h4v5z"/></g></svg>',
  shelter:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#F2A01E" stroke="#F2A01E" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M1.5 11 12 4l10.5 7z"/><path d="M5 11v10M19 11v10" fill="none" stroke-width="3"/></g></svg>',
  camp_site:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#2E9E4F" stroke="#2E9E4F" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M1.5 21 12 3l10.5 18zM12 13l3.5 8h-7z"/></g></svg>',
  spring:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#1B8FE0" stroke="#111111" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="M12 2C8 8 5.5 11.5 5.5 15a6.5 6.5 0 0 0 13 0C18.5 11.5 16 8 12 2z"/><path d="M8.6 14.5a3.6 3.6 0 0 0 2.6 3.4" fill="none" stroke="#FFFFFF" stroke-width="1.8"/><circle cx="9.6" cy="11" r="1.1" fill="#FFFFFF" stroke="none"/></g></svg>',
  drinking_water:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#0FA3B1" stroke="#0FA3B1" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M5.5 3h13l-2 18h-9zM7.5 10h9v3h-9z"/></g></svg>',
  viewpoint:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#8E44AD" stroke="#111111" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M1 12s4.5-8 11-8 11 8 11 8-4.5 8-11 8S1 12 1 12zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z"/></g></svg>',
  waterfall:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#3BA7F0" stroke="#111111" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="12" cy="20.5" rx="9" ry="2.8"/><path fill="#7D8A94" d="M1.5 2.5h7.5v13l-3 5H1.5zM22.5 2.5H15v13l3 5h4.5z"/><path d="M9 2.5h6v13.5c0 1.2-1.2 2-3 2s-3-.8-3-2z"/><path d="M12 5v9" fill="none" stroke="#FFFFFF" stroke-width="1.3"/></g></svg>',
  cave_entrance:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#5E4B3C" stroke="#5E4B3C" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M1.5 21V12a10.5 10 0 0 1 21 0v9zM8 21v-5a4 4 0 0 1 8 0v5z"/></g></svg>',
  lake:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#2F6FD6" stroke="#2F6FD6" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="12" cy="12" rx="10" ry="7" fill="none" stroke-width="2.6"/><path d="M6.5 11c1.8-1.4 3.5-1.4 5.3 0s3.5 1.4 5.3 0M8 15c1.5-1 3-1 4.5 0" fill="none" stroke-width="2"/></g></svg>',
  parking:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#2457C5" stroke="#2457C5" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M8 21V4h5.500a4.8 4.8 0 0 1 0 9.600H8" fill="none" stroke-width="3.6"/></g></svg>',
  bus_stop:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#7B4FC9" stroke="#7B4FC9" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M4 2h16a2 2 0 0 1 2 2v13H2V4a2 2 0 0 1 2-2zM4.5 5.500h15v6h-15z"/><path d="M6 17v4M18 17v4" fill="none" stroke-width="3.2"/></g></svg>',
  mountain_rescue:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#D7263D" stroke="#111111" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><rect x="1" y="1" width="22" height="22" rx="5"/><path d="M12 6v12M6 12h12" fill="none" stroke="#FFFFFF" stroke-width="4.4"/></g></svg>',
  picnic_site:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#6AAE2E" stroke="#6AAE2E" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M2 8h20v3.500H2z"/><path d="M6 11.5 3.5 21M18 11.500l2.5 9.500M12 11.500V21" fill="none" stroke-width="2.6"/></g></svg>',
  information:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#0B7A75" stroke="#0B7A75" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><circle cx="12" cy="5" r="2.4"/><path d="M12 10v11" fill="none" stroke-width="4"/></g></svg>',
  guidepost:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#C98A00" stroke="#C98A00" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M10.8 2h2.400v20h-2.400z"/><path d="M13.2 4.500h7.500l2 2.5-2 2.500h-7.500zM10.8 12H3.300l-2 2.5 2 2.500h7.500z"/></g></svg>',
  place:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#5F7D8C" stroke="#5F7D8C" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M12 22S4.5 15 4.5 9.500a7.5 7.5 0 0 1 15 0C19.5 15 12 22 12 22zM12 7a2.6 2.6 0 1 0 0 5.200A2.6 2.6 0 0 0 12 7z"/></g></svg>',
  climbing_crag:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#C0582A" stroke="#C0582A" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M1.5 21 3.5 9l4-5 3 3 4-3.5 5 5.5 1.5 12zM9 21v-6l3-2.5 3 3V21z"/></g></svg>',
  wayside_cross:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#7A5230" stroke="#7A5230" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M10.2 2h3.6v6.2H20v3.6h-6.2V22h-3.6V11.8H4V8.2h6.2z"/></g></svg>',
  ruins:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#7C6F64" stroke="#7C6F64" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M2 22V8h4.5v3.5H9V8h3.5l2.5 5.500L17 8h2.500v3.500H22V22z"/></g></svg>',
  mast:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#4B5563" stroke="#4B5563" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><circle cx="12" cy="4" r="2.2"/><path d="M12 6 6.5 22M12 6l5.500 16M8.800 15h6.400M10.400 10.500h3.200" fill="none" stroke-width="2.2"/></g></svg>',
  weather_station:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#0E7490" stroke="#0E7490" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><circle cx="5" cy="8" r="2.800"/><circle cx="19" cy="8" r="2.800"/><circle cx="12" cy="3.800" r="2.800"/><path d="M12 13 5 8M12 13l7-5M12 13V4M12 13v9" fill="none" stroke-width="2"/></g></svg>',
  barrier:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#B45309" stroke="#B45309" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M2 22V5h3.500v4H22v5.500H5.500V22z"/></g></svg>',
  via_ferrata:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#9F1239" stroke="#9F1239" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M7 2 6 22M17 2l1 20" fill="none" stroke-width="2.800"/><path d="M6.500 6.500h11M6.300 12h11.400M6.100 17.500h11.800" fill="none" stroke-width="2.200"/></g></svg>',
  couloir:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#3F6B8F" stroke="#3F6B8F" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path fill-rule="evenodd" d="M1.500 21 9 4l3 5 3-3 7.500 15zM12 11.500 10 21h4z"/></g></svg>',
  sinkhole:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#6B4F2A" stroke="#6B4F2A" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="12" cy="12" rx="10" ry="6.800" fill="none" stroke-width="2.600"/><ellipse cx="12" cy="12.500" rx="4.500" ry="2.800"/></g></svg>',
  gorge:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><g transform="translate(2 2)" fill="#2F7F6F" stroke="#2F7F6F" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"><path d="M1.500 3h7l2.500 8-2 11H1.500zM22.500 3h-7L13 11l2 11h7.500z"/></g></svg>',
};

/** Copies of the other sprites the legend draws (and the photo icon of `PhotosLayer`), by sprite name. */
export const LAYER_ICON_SVG: Record<string, string> = {
  'mtb-bicycle':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke="#5B2C83" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><circle cx="5.5" cy="16" r="3.8"/><circle cx="18.5" cy="16" r="3.8"/><path d="M5.5 16l4-8h5l4 8M9.5 8 13 16M13.5 5h3"/></g></svg>',
  'winter-snowshoe':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke="#0B5C8C" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="12" cy="12" rx="5" ry="9"/><path d="M12 3v18M7.5 8.5h9M7.5 15.5h9"/></g></svg>',
  'winter-ski':
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke="#0B5C8C" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><path d="M3 19 21 12M3 14.5 21 7.5"/><path d="M11 5.5v6M16 3.5v6" stroke-width="1.8"/></g></svg>',
  'photo-pin':
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path fill-rule="evenodd" fill="#0B5C7A" stroke="#111111" stroke-width="1.3" stroke-linejoin="round" d="M7 2h14a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zM17.5 7.5a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zM6.5 22l5.5-9.5 3.5 5 2-2.5 4 7z"/></svg>',
};

// Copies of packages/map-style/sprites/svg/hazard-<type>.svg (#1295): the same drawing on the map,
// in the report form, in the list of the trail page and in the legend. Change both together.
// A disc in the colour of the type (`HAZARD_COLORS` of `@montaro/map-style`), a white pictogram
// that differs per type (so the type never depends on colour alone) and a dark brown edge, the
// mark of community reports (not official alerts).

import type { HazardType } from './api';

export const HAZARD_ICON_SVG: Record<HazardType, string> = {
  bear:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#8A4B08" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/><g fill="#FFFFFF"><ellipse cx="14" cy="17.6" rx="4.8" ry="3.9"/><circle cx="8.4" cy="12.6" r="1.8"/><circle cx="11.7" cy="9.6" r="1.9"/><circle cx="16.3" cy="9.6" r="1.9"/><circle cx="19.6" cy="12.6" r="1.8"/></g></svg>',
  sheepdog:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#B45309" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/><path fill="#FFFFFF" d="M8.2 7.6l3 3.4h5.6l3-3.4.9 7.4c0 3.6-3 6.6-6.7 6.6s-6.7-3-6.7-6.6z"/><g fill="#B45309"><circle cx="11.6" cy="14" r="1"/><circle cx="16.4" cy="14" r="1"/><path d="M12.4 17h3.2L14 18.8z"/></g></svg>',
  infrastructure:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#6D28D9" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/><g fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12.5h6.2l1 2.2M15 14.7l1-2.2H22"/><path d="M8 12.5v7M20 12.5v7"/><path d="M6 19.5h4M18 19.5h4"/></g><path fill="#FFFFFF" d="M12.8 7.5h2.4l-.4 3.2h-1.6z"/></svg>',
  rockfall:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#475569" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/><g fill="#FFFFFF"><path d="M14.6 6.2l3.6 1.6.4 3.6-3 1.8-3.4-1.4-.6-3.2z"/><path d="M7.4 14.2l3.2-.8 2.2 2.4-.8 3.2-3.4.6-2-2.6z"/><path d="M16.6 15.4l3.6.2 1.6 2.8-1.6 2.8h-3.6l-1.6-2.8z"/></g></svg>',
  fallen_tree:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#3F6212" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/><g fill="#FFFFFF"><path d="M6.4 13.2h3v7.4h-3z"/><path d="M9.8 17.8l11.6-3.2.6 2.2-11.6 3.2z"/><circle cx="19.8" cy="12.4" r="3.4"/></g><path d="M5 21.2h18" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round"/></svg>',
  flooding:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#1D4ED8" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/><g fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"><path d="M6 11.2c1.4-1.4 2.6-1.4 4 0s2.6 1.4 4 0 2.6-1.4 4 0 2.6 1.4 4 0"/><path d="M6 15.6c1.4-1.4 2.6-1.4 4 0s2.6 1.4 4 0 2.6-1.4 4 0 2.6 1.4 4 0"/><path d="M6 20c1.4-1.4 2.6-1.4 4 0s2.6 1.4 4 0 2.6-1.4 4 0 2.6 1.4 4 0"/></g></svg>',
  other:
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12.6" fill="#0F766E" stroke="#3B1F04" stroke-width="1.6"/><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/><g fill="#FFFFFF"><rect x="12.6" y="6.8" width="2.8" height="9.4" rx="1.4"/><circle cx="14" cy="20" r="1.8"/></g></svg>',
};

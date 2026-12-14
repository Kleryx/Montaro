import type { MapPalette } from './palette';

/** Contrast maxim pentru lumină puternică: text negru cu halo alb, trasee late cu contur negru. */
export const sun: MapPalette = {
  background: '#FFFFFF',
  land: '#F5F5F0',
  forest: '#DCE9CF',
  water: '#BFDDF0',
  building: '#D0D0D0',
  road: '#FFFFFF',
  roadCasing: '#6B6B6B',
  protectedArea: '#1B5E37',
  contour: '#7A5A2B',
  trailLine: '#5A0F73',
  trailCasing: '#000000',
  text: '#000000',
  textHalo: '#FFFFFF',
  textHaloWidth: 2,
  cluster: '#000000',
  clusterText: '#FFFFFF',
  hillshade: { shadow: '#4A5A4E', highlight: '#FFFFFF', exaggeration: 0.3 },
  contourOpacity: 0.6,
  trailWidthScale: 1.5,
};

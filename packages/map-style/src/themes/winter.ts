import type { MapPalette } from './palette';

/**
 * Harta de iarnă (#712): zăpadă deschisă, pădure și relief în tonuri reci, curbele de nivel mai
 * vizibile (pantele contează iarna). Se alege din panoul de straturi, nu din tema aplicației.
 */
export const winter: MapPalette = {
  background: '#EEF3F7',
  land: '#F5F8FB',
  forest: '#C5D6D3',
  water: '#8DB9D9',
  building: '#D3DBE3',
  road: '#FFFFFF',
  roadCasing: '#B3C1CE',
  protectedArea: '#2B6A7C',
  contour: '#56789A',
  trailLine: '#7B2D8E',
  trailCasing: '#FFFFFF',
  text: '#1D2C38',
  textHalo: '#FFFFFF',
  textHaloWidth: 1.5,
  cluster: '#1D2C38',
  clusterText: '#FFFFFF',
  hillshade: { shadow: '#2F4A66', highlight: '#FFFFFF', exaggeration: 0.65 },
  contourOpacity: 0.6,
  trailWidthScale: 0.7,
};

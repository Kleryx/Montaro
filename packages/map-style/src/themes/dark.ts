import type { MapPalette } from './palette';

export const dark: MapPalette = {
  background: '#101915',
  land: '#16221C',
  forest: '#1C3025',
  water: '#1B3A52',
  building: '#26332B',
  road: '#3A4A40',
  roadCasing: '#101915',
  protectedArea: '#5FBF86',
  contour: '#9C8458',
  trailLine: '#D9A6F0',
  trailCasing: '#101915',
  text: '#F7F8F3',
  textHalo: '#101915',
  textHaloWidth: 1.5,
  cluster: '#F7F8F3',
  clusterText: '#101915',
  hillshade: { shadow: '#000000', highlight: '#3A4A40', exaggeration: 0.35 },
  contourOpacity: 0.6,
  trailWidthScale: 1,
};

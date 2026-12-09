import type { MapPalette } from './palette';

export const light: MapPalette = {
  background: '#F4F1EA',
  land: '#E6EBD9',
  forest: '#CFDDBF',
  water: '#A9CCE3',
  building: '#D8D2C4',
  road: '#FFFFFF',
  roadCasing: '#C9C2B0',
  protectedArea: '#2E7D4F',
  contour: '#B08D57',
  trailCasing: '#FFFFFF',
  text: '#26332B',
  textHalo: '#FFFFFF',
  textHaloWidth: 1.5,
  cluster: '#26332B',
  clusterText: '#FFFFFF',
  hillshade: { shadow: '#33433A', highlight: '#FFFFFF', exaggeration: 0.55 },
  // Trasee subțiri în culoarea marcajului; relieful duce harta (direcția A, #604).
  trailWidthScale: 0.7,
};

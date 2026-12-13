import type { MapPalette } from './palette';

export const light: MapPalette = {
  background: '#F4F3EC',
  land: '#E6EBD9',
  forest: '#8FBF7A',
  water: '#A9CCE3',
  building: '#D8D2C4',
  road: '#FFFFFF',
  roadCasing: '#C9C2B0',
  protectedArea: '#2E7D4F',
  contour: '#9A7448',
  trailCasing: '#FFFFFF',
  text: '#26332B',
  // Halou subțire, în culoarea fundalului: textul se citește peste linii fără contur alb vizibil.
  textHalo: 'rgba(244, 243, 236, 0.7)',
  textHaloWidth: 1,
  cluster: '#26332B',
  clusterText: '#FFFFFF',
  hillshade: { shadow: '#3F4A44', highlight: '#FFFFFF', exaggeration: 0.35 },
  contourOpacity: 0.5,
  // Culori după altitudine: verde în văi, bej la mijloc, aproape alb pe creste.
  topo: {
    elevation: [
      [300, '#CFE0B4'],
      [700, '#DCE6BC'],
      [1100, '#E9E9C6'],
      [1500, '#EFE5C8'],
      [1900, '#F3EDE0'],
      [2300, '#FBFAF6'],
    ],
    scrub: '#B5D39C',
    rock: '#E2DFD8',
    coverOpacity: 0.85,
  },
  // Trasee subțiri în culoarea marcajului; relieful duce harta (direcția A, #604).
  trailWidthScale: 0.7,
};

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
  trailLine: '#7B2D8E',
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
      // Câmpia deschisă, dealurile și munții mici mai închiși, ca relieful să se vadă de departe.
      [100, '#EEEBD3'],
      [350, '#D6DFB4'],
      [700, '#AECB8E'],
      [1200, '#C3CF98'],
      [1600, '#DDD6AE'],
      [2000, '#EDE6D6'],
      [2400, '#FBFAF6'],
    ],
    scrub: '#B5D39C',
    rock: '#E2DFD8',
    coverOpacity: 0.85,
  },
  // Trasee subțiri în culoarea marcajului; relieful duce harta (direcția A, #604).
  trailWidthScale: 0.7,
};

/** Culorile unei teme de hartă. Culorile de marcaj sunt aceleași în toate temele. */
export interface MapPalette {
  background: string;
  land: string;
  forest: string;
  water: string;
  building: string;
  road: string;
  roadCasing: string;
  protectedArea: string;
  contour: string;
  /** Linia traseelor: o singură culoare, oricare ar fi marcajul (#1084). Culorile marcajului rămân pe simboluri. */
  trailLine: string;
  /** Conturul traseelor. */
  trailCasing: string;
  text: string;
  textHalo: string;
  /** Grosimea haloului etichetelor, în px. */
  textHaloWidth: number;
  cluster: string;
  clusterText: string;
  hillshade: { shadow: string; highlight: string; exaggeration: number };
  /** Opacitatea curbelor de nivel. */
  contourOpacity: number;
  /**
   * Hartă topo (varianta B): terenul colorat după altitudine (perechi metri → culoare), iar peste el doar pădurea,
   * tufărișul și stânca. Fără ea, tot terenul are culoarea `land`.
   */
  topo?: { elevation: Array<[number, string]>; scrub: string; rock: string; coverOpacity: number };
  /** Înmulțitorul lățimii liniilor de traseu (1 = lățimea de bază). */
  trailWidthScale: number;
}

/** Marcajele turistice: identice în toate temele (#103). */
export const MARKING_COLORS = {
  red: '#D7263D',
  blue: '#1E5BB8',
  yellow: '#E8B400',
  other: '#6B7A70',
} as const;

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
  /**
   * Cum se întunecă relieful din afara țării (o imagine luminoasă, aceeași în toate temele).
   * Fără el, imaginea apare așa cum e.
   */
  outsideRelief?: { brightnessMax: number; saturation: number; contrast: number };
  /** Opacitatea curbelor de nivel. */
  contourOpacity: number;
  /**
   * Hartă topo (varianta B): terenul colorat după altitudine (perechi metri → culoare), iar peste el doar pădurea,
   * tufărișul și stânca. Fără ea, tot terenul are culoarea `land`.
   */
  topo?: { elevation: Array<[number, string]>; scrub: string; rock: string; coverOpacity: number };
  /** Înmulțitorul lățimii liniilor de traseu (1 = lățimea de bază). */
  trailWidthScale: number;
  /**
   * Ce există deja în tile-urile de bază și se desenează discret (#1077): drumuri pe tipuri, cale ferată,
   * transport pe cablu, abrupturi, creste, teren. Culori calme, ca traseele marcate să rămână cele mai vizibile.
   */
  detail: {
    roadMajor: string;
    roadPrimary: string;
    roadSecondary: string;
    track: string;
    path: string;
    rail: string;
    railTie: string;
    aerialway: string;
    cliff: string;
    ridge: string;
    scrub: string;
    rock: string;
    wetland: string;
    wetlandLine: string;
  };
}

/** Marcajele turistice: identice în toate temele (#103). */
export const MARKING_COLORS = {
  red: '#D7263D',
  blue: '#1E5BB8',
  yellow: '#E8B400',
  other: '#6B7A70',
} as const;

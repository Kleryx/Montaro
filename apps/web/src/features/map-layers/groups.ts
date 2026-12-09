/** A switch in the layers panel: one name for the user, one or more style groups behind it. */
export interface LayerToggle {
  id: string;
  /** Values of `metadata["montaro:group"]` that the switch shows or hides. */
  groups: readonly string[];
  /** Shown before the user chooses; missing means shown. */
  defaultShown?: boolean;
}

/** In display order. A switch appears only when the current style has layers of one of its groups. */
export const LAYER_TOGGLES: readonly LayerToggle[] = [
  // The satellite base map (#643): off until the user turns it on.
  { id: 'satellite', groups: ['satellite'], defaultShown: false },
  { id: 'trails', groups: ['trails', 'trail_labels', 'trailheads'] },
  { id: 'pois', groups: ['pois'] },
  { id: 'relief', groups: ['hillshade'] },
  { id: 'contours', groups: ['contours'] },
  { id: 'protected_areas', groups: ['protected_areas'] },
  { id: 'alerts', groups: ['alerts'] },
  { id: 'hazards', groups: ['hazards'] },
  { id: 'slope', groups: ['slope'] },
  { id: 'signal', groups: ['signal'] },
  { id: 'transport', groups: ['transport'] },
];

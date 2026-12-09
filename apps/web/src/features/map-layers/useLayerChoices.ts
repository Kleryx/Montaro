'use client';

import { GROUP_METADATA_KEY } from '@montaro/map-style';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useMap } from '@/features/map';
import { LAYER_TOGGLES } from './groups';
import { type LayerChoices, readChoices, writeChoices } from './storage';

/** The user's choice for a switch, else its default (shown unless `defaultShown: false`). */
function shownFor(choices: LayerChoices, id: string): boolean {
  const choice = choices[id];
  if (choice !== undefined) return choice;
  return LAYER_TOGGLES.find((toggle) => toggle.id === id)?.defaultShown ?? true;
}

export interface LayerChoicesState {
  /** Switches that have layers in the current style, in display order. */
  available: string[];
  /** Style groups present in the style and shown (for the legend). */
  activeGroups: string[];
  isShown: (id: string) => boolean;
  setShown: (id: string, shown: boolean) => void;
}

/**
 * Keeps the saved choices, applies them to the map as `visibility` on every layer of the group
 * (again after a theme or language change, and for layers added later) and tells which switches exist.
 */
export function useLayerChoices(): LayerChoicesState {
  const { map, styleVersion } = useMap();
  const [choices, setChoices] = useState<LayerChoices>(readChoices);
  const [present, setPresent] = useState<string[]>([]);
  const choicesRef = useRef(choices);
  choicesRef.current = choices;

  const apply = useCallback(() => {
    if (!map) return;
    const layers = map.getStyle().layers;
    const groups = new Set<string>();
    for (const layer of layers) {
      const group = (layer.metadata as Record<string, unknown> | undefined)?.[GROUP_METADATA_KEY];
      if (typeof group !== 'string') continue;
      groups.add(group);
      const toggle = LAYER_TOGGLES.find((item) => item.groups.includes(group));
      if (!toggle) continue;
      const wanted = shownFor(choicesRef.current, toggle.id) ? 'visible' : 'none';
      const current =
        (map.getLayoutProperty(layer.id, 'visibility') as string | undefined) ?? 'visible';
      if (current !== wanted) map.setLayoutProperty(layer.id, 'visibility', wanted);
    }
    const next = [...groups].sort();
    setPresent((previous) => (previous.join('|') === next.join('|') ? previous : next));
  }, [map]);

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    apply();
  }, [map, styleVersion, choices, apply]);

  // Layers that features add after the style loaded (`useMapLayer`).
  useEffect(() => {
    if (!map) return;
    map.on('styledata', apply);
    return () => {
      map.off('styledata', apply);
    };
  }, [map, apply]);

  const isShown = useCallback((id: string) => shownFor(choices, id), [choices]);
  const setShown = useCallback((id: string, shown: boolean) => {
    const next = { ...choicesRef.current, [id]: shown };
    choicesRef.current = next;
    setChoices(next);
    writeChoices(next);
  }, []);

  const available = LAYER_TOGGLES.filter((toggle) =>
    toggle.groups.some((group) => present.includes(group)),
  ).map((toggle) => toggle.id);
  const activeGroups = LAYER_TOGGLES.filter(
    (toggle) => available.includes(toggle.id) && shownFor(choices, toggle.id),
  ).flatMap((toggle) => toggle.groups.filter((group) => present.includes(group)));
  // Groups without a switch (basemap, mtb, ...) are always shown.
  const unswitched = present.filter(
    (group) => !LAYER_TOGGLES.some((toggle) => toggle.groups.includes(group)),
  );

  return { available, activeGroups: [...activeGroups, ...unswitched], isShown, setShown };
}

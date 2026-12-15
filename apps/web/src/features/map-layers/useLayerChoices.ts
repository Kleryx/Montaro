'use client';

import { GROUP_METADATA_KEY } from '@montaro/map-style';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useMap } from '@/features/map';
import { useSession } from '@/lib/session';

import { fetchMapPreferences, saveMapPreferences } from './api';
import {
  ALWAYS_SHOWN,
  type Basemap,
  LAYER_TOGGLES,
  POI_CATEGORY_GROUPS,
  poiChoiceId,
  SATELLITE_BASEMAPS,
} from './groups';
import {
  type LayerChoices,
  readBasemap,
  readChoices,
  writeBasemap,
  writeChoices,
} from './storage';

/** Basemap layers that only make sense on the drawn map; hidden over the satellite image. */
const MAP_ONLY_LAYERS = new Set(['buildings']);
/** Names and roads, hidden on the plain satellite image and kept on the hybrid one. */
const NAME_LAYERS = new Set(['roads', 'roads-track', 'roads-path', 'places']);
/** The image already has its own light and shadow. */
const HIDDEN_ON_SATELLITE_GROUPS = new Set(['hillshade']);
/** Labels that get light text on a dark halo over the image, so they read on light and dark ground. */
const HYBRID_LABELS = new Set([
  'places',
  'pois',
  'peaks',
  'trails-labels',
  'pois-poi_wayside_cross',
  'pois-poi_ruins',
  'pois-poi_via_ferrata',
  'pois-poi_weather_station',
  'pois-poi_landforms',
]);
const HYBRID_TEXT = { 'text-color': '#FFFFFF', 'text-halo-color': '#1B1F1C', 'text-halo-width': 1.8 };
type LabelPaint = keyof typeof HYBRID_TEXT;

/** What the base map asks of a layer: hidden, or no say (the switches decide). */
function hiddenByBasemap(basemap: Basemap, id: string, group: string): boolean {
  if (group === 'satellite') return !SATELLITE_BASEMAPS.includes(basemap);
  if (WINTER_ONLY_GROUPS.has(group)) return basemap !== 'winter';
  if (!SATELLITE_BASEMAPS.includes(basemap)) return false;
  if (MAP_ONLY_LAYERS.has(id) || HIDDEN_ON_SATELLITE_GROUPS.has(group)) return true;
  return basemap === 'satellite' && NAME_LAYERS.has(id);
}

/** Switches the winter map turns on until the user chooses otherwise (#712). */
const WINTER_DEFAULTS = new Set(['slope']);
/** Groups shown only on the winter map: the official avalanche bulletin. */
const WINTER_ONLY_GROUPS = new Set(['avalanche']);

/** The user's choice for a switch, else its default (shown unless `defaultShown: false`). */
function shownFor(choices: LayerChoices, id: string, basemap: Basemap): boolean {
  if (ALWAYS_SHOWN.has(id) || id.startsWith(poiChoiceId(''))) return true;
  const choice = choices[id];
  if (choice !== undefined) return choice;
  if (basemap === 'winter' && WINTER_DEFAULTS.has(id)) return true;
  return LAYER_TOGGLES.find((toggle) => toggle.id === id)?.defaultShown ?? true;
}

export interface LayerChoicesState {
  /** Switches that have layers in the current style, in display order. */
  available: string[];
  /** Style groups present in the style and shown (for the legend). */
  activeGroups: string[];
  isShown: (id: string) => boolean;
  /** Categories of the points of interest the user switched off (#716). */
  hiddenPoiCategories: string[];
  /** Categories of the points of interest that are switched on (for the legend). */
  shownPoiCategories: string[];
  setShown: (id: string, shown: boolean) => void;
  /** Whether the style has the satellite image (its source is configured). */
  hasSatellite: boolean;
  /** Logged in, the settings are kept on the account; this is set when saving there failed. */
  saveFailed: boolean;
  basemap: Basemap;
  setBasemap: (basemap: Basemap) => void;
}

/**
 * Keeps the saved choices, applies them to the map as `visibility` on every layer of the group
 * (again after a theme or language change, and for layers added later) and tells which switches exist.
 */
export function useLayerChoices(): LayerChoicesState {
  const { map, styleVersion } = useMap();
  const [choices, setChoices] = useState<LayerChoices>(readChoices);
  const [basemap, setBasemapState] = useState<Basemap>(readBasemap);
  const [present, setPresent] = useState<string[]>([]);
  const choicesRef = useRef(choices);
  choicesRef.current = choices;
  const basemapRef = useRef(basemap);
  basemapRef.current = basemap;
  // The theme's own label colours, kept while the hybrid map overrides them; a new style starts over.
  const labelPaint = useRef<{ style: number; paint: Map<string, Record<LabelPaint, unknown>> }>({
    style: -1,
    paint: new Map(),
  });

  const apply = useCallback(() => {
    if (!map) return;
    // Without the satellite source (not configured) every choice shows the drawn map.
    const chosen = basemapRef.current;
    const basemap: Basemap =
      SATELLITE_BASEMAPS.includes(chosen) && !map.getLayer('satellite') ? 'map' : chosen;
    const saved = labelPaint.current;
    if (saved.style !== styleVersion) {
      saved.style = styleVersion;
      saved.paint = new Map();
    }
    const applyLabelPaint = (id: string) => {
      const hybrid = basemap === 'hybrid';
      let original = saved.paint.get(id);
      if (!original) {
        original = {
          'text-color': map.getPaintProperty(id, 'text-color'),
          'text-halo-color': map.getPaintProperty(id, 'text-halo-color'),
          'text-halo-width': map.getPaintProperty(id, 'text-halo-width'),
        };
        saved.paint.set(id, original);
      }
      for (const key of Object.keys(HYBRID_TEXT) as LabelPaint[]) {
        const wanted = hybrid ? HYBRID_TEXT[key] : original[key];
        if (JSON.stringify(map.getPaintProperty(id, key)) !== JSON.stringify(wanted)) {
          map.setPaintProperty(id, key, wanted as never);
        }
      }
    };
    const layers = map.getStyle().layers;
    const groups = new Set<string>();
    for (const layer of layers) {
      const group = (layer.metadata as Record<string, unknown> | undefined)?.[GROUP_METADATA_KEY];
      if (typeof group !== 'string') continue;
      groups.add(group);
      if (HYBRID_LABELS.has(layer.id)) applyLabelPaint(layer.id);
      const toggle = LAYER_TOGGLES.find((item) => item.groups.includes(group));
      const hidden =
        hiddenByBasemap(basemap, layer.id, group) ||
        (toggle !== undefined && !shownFor(choicesRef.current, toggle.id, basemap));
      // Layers with neither a switch nor a base map rule keep the style's own visibility.
      const ruled =
        toggle !== undefined ||
        group === 'satellite' ||
        WINTER_ONLY_GROUPS.has(group) ||
        MAP_ONLY_LAYERS.has(layer.id) ||
        NAME_LAYERS.has(layer.id) ||
        HIDDEN_ON_SATELLITE_GROUPS.has(group);
      if (!ruled) continue;
      const wanted = hidden ? 'none' : 'visible';
      const current =
        (map.getLayoutProperty(layer.id, 'visibility') as string | undefined) ?? 'visible';
      if (current !== wanted) map.setLayoutProperty(layer.id, 'visibility', wanted);
    }
    const next = [...groups].sort();
    setPresent((previous) => (previous.join('|') === next.join('|') ? previous : next));
  }, [map, styleVersion]);

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    apply();
  }, [map, styleVersion, choices, basemap, apply]);

  // Layers that features add after the style loaded (`useMapLayer`).
  useEffect(() => {
    if (!map) return;
    map.on('styledata', apply);
    return () => {
      map.off('styledata', apply);
    };
  }, [map, apply]);

  const hasSatellite = present.includes('satellite');
  const shownBasemap: Basemap =
    SATELLITE_BASEMAPS.includes(basemap) && !hasSatellite ? 'map' : basemap;
  const isShown = useCallback(
    (id: string) => shownFor(choices, id, shownBasemap),
    [choices, shownBasemap],
  );
  // Logged in, the settings live on the account (and in this browser as a copy); otherwise only in
  // this browser (owner, 12.12.2026).
  const { status } = useSession();
  const loggedIn = status === 'authenticated';
  const [saveFailed, setSaveFailed] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveToAccount = useCallback(() => {
    if (!loggedIn) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveMapPreferences({ basemap: basemapRef.current, layers: choicesRef.current }).then(
        () => setSaveFailed(false),
        () => setSaveFailed(true),
      );
    }, 600);
  }, [loggedIn]);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  useEffect(() => {
    if (!loggedIn) return;
    const controller = new AbortController();
    fetchMapPreferences(controller.signal).then(
      (saved) => {
        const empty = saved.basemap === null && Object.keys(saved.layers).length === 0;
        if (empty) {
          // First time on this account: it keeps what this browser already had.
          saveToAccount();
          return;
        }
        choicesRef.current = saved.layers;
        setChoices(saved.layers);
        writeChoices(saved.layers);
        if (saved.basemap) {
          basemapRef.current = saved.basemap;
          setBasemapState(saved.basemap);
          writeBasemap(saved.basemap);
        }
      },
      () => {
        if (!controller.signal.aborted) setSaveFailed(true);
      },
    );
    return () => controller.abort();
  }, [loggedIn, saveToAccount]);

  const setShown = useCallback(
    (id: string, shown: boolean) => {
      const next = { ...choicesRef.current, [id]: shown };
      choicesRef.current = next;
      setChoices(next);
      writeChoices(next);
      saveToAccount();
    },
    [saveToAccount],
  );
  const setBasemap = useCallback(
    (next: Basemap) => {
      basemapRef.current = next;
      setBasemapState(next);
      writeBasemap(next);
      saveToAccount();
    },
    [saveToAccount],
  );

  const available = LAYER_TOGGLES.filter((toggle) =>
    toggle.groups.some((group) => present.includes(group)),
  ).map((toggle) => toggle.id);
  const activeGroups = LAYER_TOGGLES.filter(
    (toggle) => available.includes(toggle.id) && shownFor(choices, toggle.id, shownBasemap),
  ).flatMap((toggle) => toggle.groups.filter((group) => present.includes(group)));
  // Groups without a switch (basemap, mtb, ...) are always shown.
  const unswitched = present.filter(
    (group) => !LAYER_TOGGLES.some((toggle) => toggle.groups.includes(group)),
  );

  // The legend lists what the base map really shows: over the image the relief is hidden, and the
  // avalanche bulletin is only on the winter map.
  const onImage = SATELLITE_BASEMAPS.includes(shownBasemap);
  const legendGroups = [...activeGroups, ...unswitched].filter(
    (group) =>
      (group !== 'satellite' || onImage) &&
      (!onImage || !HIDDEN_ON_SATELLITE_GROUPS.has(group)) &&
      (!WINTER_ONLY_GROUPS.has(group) || shownBasemap === 'winter'),
  );

  // Points of interest are always shown, every category (owner, 12.12.2026).
  const hiddenPoiCategories: string[] = [];
  // Categories with a switch of their own (#1078) are listed only while it is on.
  const shownPoiCategories = POI_CATEGORY_GROUPS.filter((group) => {
    const toggle = LAYER_TOGGLES.find((item) => item.id === group.id);
    return !toggle || (available.includes(toggle.id) && shownFor(choices, toggle.id, shownBasemap));
  }).flatMap((group) => group.categories);

  return {
    available,
    activeGroups: legendGroups,
    isShown,
    hiddenPoiCategories,
    shownPoiCategories,
    setShown,
    hasSatellite,
    saveFailed,
    basemap: shownBasemap,
    setBasemap,
  };
}

import type { LayerSpecification } from '@maplibre/maplibre-gl-style-spec';

import type { MAP_LAYER_GROUPS } from './groups';
import type { MapPalette, MapTheme } from './themes';

export type MapLocale = 'ro' | 'en';
export type { MapTheme };
export type MapLayerGroup = (typeof MAP_LAYER_GROUPS)[number];

/** Răspunsul `GET /api/v1/map/config` (issue #35). O sursă `null` lipsește din Martin. */
export interface MapConfig {
  data_version: string;
  tiles_base_url: string;
  sources: Record<string, string | null>;
  sprite: string | null;
  glyphs: string | null;
  attribution: string[];
  max_bounds: [number, number, number, number] | number[];
}

export interface BuildStyleOptions {
  theme: MapTheme;
  locale: MapLocale;
  config: MapConfig;
  /** Grupurile afișate; implicit toate. */
  enabledGroups?: readonly string[];
  /**
   * Relieful din afara României (imagine WebP inline, `data:` URL). Implicit `true`. Aplicația mobilă
   * trimite `false`: MapLibre Native nu poate citi un `data:` URL ca sursă (#1315).
   */
  outsideRelief?: boolean;
}

export interface LegendEntry {
  color?: string;
  icon?: string;
  /** `<namespace>.<cheie>` într-un fișier din `packages/i18n/locales`. */
  labelKey: string;
}

/** Un modul de straturi completat de alte issues (`layers/slope.ts` etc.). */
export interface LayerModule {
  group: string;
  layers: LayerSpecification[];
  legend: LegendEntry[];
}

export interface LayerContext {
  locale: MapLocale;
  palette: MapPalette;
}

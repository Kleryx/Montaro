export {
  ALL_LAYER_GROUPS,
  EXTRA_LAYER_GROUPS,
  GROUP_METADATA_KEY,
  MAP_LAYER_GROUPS,
} from './groups';
export { trailColor, trailOffset, trailWidth, TRAIL_WIDTH_STOPS } from './expressions';
export { MAP_THEMES, MARKING_COLORS } from './themes';
export type { MapPalette } from './themes';
export { buildStyle, getLegendEntries, groupOf } from './style';
export { SATELLITE_ATTRIBUTION, SATELLITE_LAYER_ID } from './layers/satellite';
export type {
  BuildStyleOptions,
  LayerModule,
  LegendEntry,
  MapConfig,
  MapLayerGroup,
  MapLocale,
  MapTheme,
} from './types';

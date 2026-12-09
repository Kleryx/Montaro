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
export {
  SATELLITE_ATTRIBUTION,
  SATELLITE_LAYER_ID,
  satelliteAttribution,
} from './layers/satellite';
export {
  ATTRIBUTION_METADATA_KEY,
  WEATHER_GROUP,
  WEATHER_LAYER_ID,
  WEATHER_LAYERS,
  WEATHER_OPACITY,
  WEATHER_SOURCE_ID,
  weatherLayer,
} from './layers/weather';
export type { WeatherLayerName } from './layers/weather';
export type {
  BuildStyleOptions,
  LayerModule,
  LegendEntry,
  MapConfig,
  MapLayerGroup,
  MapLocale,
  MapTheme,
} from './types';

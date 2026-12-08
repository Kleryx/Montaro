import type { TrailDetail } from '@/features/trail-page/api';

import { TrailWeatherPanel } from './TrailWeatherPanel';

/** Slot of the trail page: the forecast for the start, the highest point and the end. */
export function WeatherSection({ trail }: { trail: TrailDetail }) {
  return <TrailWeatherPanel slug={trail.slug} maxEleM={trail.max_ele_m} />;
}

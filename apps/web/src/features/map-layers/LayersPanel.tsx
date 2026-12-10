'use client';

import { SegmentedControl, Switch, Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { BASEMAPS, type Basemap, SATELLITE_BASEMAPS } from './groups';
import { Legend } from './Legend';
import { SunShadowGroup } from './SunShadowGroup';
import type { LayerChoicesState } from './useLayerChoices';
import { SHADOW_GROUP, type SunShadowState } from '@/features/map-terrain';
import type { WeatherState } from './weather/useWeather';
import { WeatherGroup } from './weather/WeatherGroup';

/** The two tabs of the panel: the switches (with the weather group) and the legend. */
export function LayersPanel({
  layers,
  weather,
  shadow,
}: {
  layers: LayerChoicesState;
  weather: WeatherState;
  shadow: SunShadowState;
}) {
  const t = useTranslations('map-layers');
  return (
    <Tabs
      label={t('tabs.label')}
      items={[
        {
          value: 'layers',
          label: t('tabs.layers'),
          content: (
            <>
              <SegmentedControl
                label={t('basemap.label')}
                options={BASEMAPS.filter(
                  (value) => layers.hasSatellite || !SATELLITE_BASEMAPS.includes(value),
                ).map((value) => ({ value, label: t(`basemap.${value}`) }))}
                value={layers.basemap}
                onValueChange={(value) => layers.setBasemap(value as Basemap)}
                fullWidth
                className="mb-3"
              />
              <ul aria-label={t('groups.label')} className="flex flex-col">
                {layers.available.map((id) => (
                  <li key={id}>
                    <Switch
                      label={t(`groups.${id}`)}
                      checked={layers.isShown(id)}
                      onCheckedChange={(checked) => layers.setShown(id, checked)}
                    />
                  </li>
                ))}
              </ul>
              <WeatherGroup weather={weather} />
              <SunShadowGroup shadow={shadow} />
            </>
          ),
        },
        {
          value: 'legend',
          label: t('tabs.legend'),
          content: (
            <Legend
              activeGroups={
                shadow.enabled ? [...layers.activeGroups, SHADOW_GROUP] : layers.activeGroups
              }
            />
          ),
        },
      ]}
    />
  );
}

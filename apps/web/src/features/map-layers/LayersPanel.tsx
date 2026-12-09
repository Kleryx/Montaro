'use client';

import { Switch, Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { Legend } from './Legend';
import type { LayerChoicesState } from './useLayerChoices';
import type { WeatherState } from './weather/useWeather';
import { WeatherGroup } from './weather/WeatherGroup';

/** The two tabs of the panel: the switches (with the weather group) and the legend. */
export function LayersPanel({
  layers,
  weather,
}: {
  layers: LayerChoicesState;
  weather: WeatherState;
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
            </>
          ),
        },
        {
          value: 'legend',
          label: t('tabs.legend'),
          content: <Legend activeGroups={layers.activeGroups} />,
        },
      ]}
    />
  );
}

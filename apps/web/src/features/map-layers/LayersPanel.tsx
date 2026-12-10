'use client';

import { SegmentedControl, Switch, Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import {
  BASEMAPS,
  type Basemap,
  POI_CATEGORY_GROUPS,
  poiChoiceId,
  SATELLITE_BASEMAPS,
} from './groups';
import { Legend } from './Legend';
import { SnowGroup } from './snow/SnowGroup';
import type { SnowState } from './snow/useSnow';
import { SunShadowGroup } from './SunShadowGroup';
import type { LayerChoicesState } from './useLayerChoices';
import { SHADOW_GROUP, type SunShadowState } from '@/features/map-terrain';
import type { WeatherState } from './weather/useWeather';
import { WeatherGroup } from './weather/WeatherGroup';

/** The two tabs of the panel: the switches (with the weather group) and the legend. */
export function LayersPanel({
  layers,
  weather,
  snow,
  shadow,
  onlyOpenHuts,
  setOnlyOpenHuts,
}: {
  layers: LayerChoicesState;
  weather: WeatherState;
  /** Missing means no snow group (the panel is then as before #714). */
  snow?: SnowState;
  shadow: SunShadowState;
  onlyOpenHuts: boolean;
  setOnlyOpenHuts: (value: boolean) => void;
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
                    {id === 'pois' && layers.isShown(id) ? (
                      <div className="mb-2 ml-4 border-l-2 border-border pl-3">
                        <ul aria-label={t('poiCategories.label')} className="flex flex-col">
                          {POI_CATEGORY_GROUPS.map((group) => (
                            <li key={group.id}>
                              <Switch
                                label={t(`poiCategories.${group.id}`)}
                                checked={layers.isShown(poiChoiceId(group.id))}
                                onCheckedChange={(checked) =>
                                  layers.setShown(poiChoiceId(group.id), checked)
                                }
                              />
                            </li>
                          ))}
                        </ul>
                        <Switch
                          label={t('huts.onlyOpen')}
                          checked={onlyOpenHuts}
                          onCheckedChange={setOnlyOpenHuts}
                        />
                        <p className="text-xs text-text-muted">{t('huts.onlyOpenHint')}</p>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              <WeatherGroup weather={weather} />
              {snow ? <SnowGroup snow={snow} /> : null}
              <SunShadowGroup shadow={shadow} />
            </>
          ),
        },
        {
          value: 'legend',
          label: t('tabs.legend'),
          content: (
            <Legend
              poiCategories={layers.shownPoiCategories}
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

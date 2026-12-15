'use client';

import { cn, Switch, Tabs } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { ALWAYS_SHOWN, BASEMAP_CHOICES, type Basemap, SATELLITE_BASEMAPS } from './groups';
import { LayerThumb, previewSrc } from './LayerPreview';
import { FilterActiveNote, Legend } from './Legend';
import { SnowGroup } from './snow/SnowGroup';
import type { SnowState } from './snow/useSnow';
import { SunShadowGroup } from './SunShadowGroup';
import type { LayerChoicesState } from './useLayerChoices';
import {
  DaylightGroup,
  type DaylightState,
  SHADOW_GROUP,
  type SunShadowState,
} from '@/features/map-terrain';
import type { WeatherState } from './weather/useWeather';
import { WeatherGroup } from './weather/WeatherGroup';

export type PanelTab = 'layers' | 'legend';

/** The two tabs of the panel: the switches (with the weather group) and the legend. */
export function LayersPanel({
  layers,
  weather,
  snow,
  shadow,
  daylight,
  tab,
  onTabChange,
}: {
  layers: LayerChoicesState;
  weather: WeatherState;
  /** Missing means no snow group (the panel is then as before #714). */
  snow?: SnowState;
  shadow: SunShadowState;
  /** „Lumina zilei”, on /explore; missing means no daylight group. */
  daylight?: DaylightState;
  /** The open tab, when the page chooses it (the legend button opens the legend tab). */
  tab?: PanelTab;
  onTabChange?: (tab: PanelTab) => void;
}) {
  const t = useTranslations('map-layers');
  return (
    <>
    <FilterActiveNote filter={layers.symbolFilter} />
    <Tabs
      label={t('tabs.label')}
      {...(tab ? { value: tab, onValueChange: (value: string) => onTabChange?.(value as PanelTab) } : {})}
      items={[
        {
          value: 'layers',
          label: t('tabs.layers'),
          content: (
            <>
              <div
                role="radiogroup"
                aria-label={t('basemap.label')}
                className="mb-4 grid auto-cols-fr grid-flow-col gap-2"
              >
                {BASEMAP_CHOICES.filter(
                  (value) => layers.hasSatellite || !SATELLITE_BASEMAPS.includes(value),
                ).map((value) => {
                  const selected = layers.basemap === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => layers.setBasemap(value as Basemap)}
                      className={cn(
                        'group flex cursor-pointer flex-col items-stretch gap-1.5 rounded-[14px] p-1 text-sm font-medium text-text-muted outline-none transition-colors duration-150 hover:text-text focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none',
                        selected && 'text-text',
                      )}
                    >
                      <span
                        className={cn(
                          'relative block aspect-[4/3] overflow-hidden rounded-[10px] ring-1 ring-border transition-[box-shadow,transform] duration-200 group-hover:-translate-y-px motion-reduce:transition-none',
                          selected && 'shadow-raised ring-2 ring-focus',
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- tiny static pictures */}
                        <img
                          src={previewSrc(value)}
                          alt=""
                          width={96}
                          height={72}
                          className="size-full object-cover"
                        />
                        {selected ? (
                          <span
                            aria-hidden="true"
                            className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-accent text-on-accent shadow"
                          >
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                              <path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                        ) : null}
                      </span>
                      <span className="text-center">{t(`basemap.${value}`)}</span>
                    </button>
                  );
                })}
              </div>
              <ul aria-label={t('groups.label')} className="flex flex-col gap-2">
                {layers.available
                  .filter((id) => !ALWAYS_SHOWN.has(id))
                  .map((id) => (
                    <li key={id} className="flex items-center gap-3">
                      <LayerThumb id={id} active={layers.isShown(id)} />
                      <Switch
                        label={t(`groups.${id}`)}
                        checked={layers.isShown(id)}
                        onCheckedChange={(checked) => layers.setShown(id, checked)}
                        className="flex-1"
                      />
                    </li>
                  ))}
              </ul>
              {layers.saveFailed ? (
                <p role="status" className="mt-2 text-sm text-error">
                  {t('preferences.saveFailed')}
                </p>
              ) : null}
              <WeatherGroup weather={weather} />
              {snow ? <SnowGroup snow={snow} /> : null}
              <SunShadowGroup shadow={shadow} />
              {daylight ? (
                <DaylightGroup
                  daylight={daylight}
                  thumb={<LayerThumb id="daylight" active={daylight.day !== null} />}
                />
              ) : null}
            </>
          ),
        },
        {
          value: 'legend',
          label: t('tabs.legend'),
          content: (
            <Legend
              poiCategories={layers.shownPoiCategories}
              symbolFilter={layers.symbolFilter}
              activeGroups={
                shadow.enabled ? [...layers.activeGroups, SHADOW_GROUP] : layers.activeGroups
              }
            />
          ),
        },
      ]}
    />
    </>
  );
}

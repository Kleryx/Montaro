'use client';

import type { GeoJSONSource } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

import {
  bounds,
  type DayLine,
  dayStyle,
  labelLayers,
  labelsData,
  lineLayers,
  linesData,
  TRIP_LABELS_SOURCE,
  TRIP_LAYER_GROUP,
  TRIP_LINES_SOURCE,
} from './layers';

function TripLayers({ days }: { days: DayLine[] }) {
  const t = useTranslations('trips');
  const { map, styleVersion } = useMap();
  const lines = useMemo(() => linesData(days), [days]);
  const labels = useMemo(() => labelsData(days, (day) => t('map.dayLabel', { day })), [days, t]);

  useMapLayer({
    id: TRIP_LINES_SOURCE,
    group: TRIP_LAYER_GROUP,
    source: { type: 'geojson', data: lines },
    layers: lineLayers(),
  });
  // Text needs the style's glyphs; without them the legend below still names every day.
  const hasGlyphs = Boolean(map?.getStyle()?.glyphs);
  useMapLayer({
    id: TRIP_LABELS_SOURCE,
    group: TRIP_LAYER_GROUP,
    source: { type: 'geojson', data: labels },
    layers: hasGlyphs ? labelLayers() : [],
  });

  // The sources are read once per style; new days reach the map through `setData`.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(TRIP_LINES_SOURCE) as GeoJSONSource | undefined)?.setData(lines);
    (map.getSource(TRIP_LABELS_SOURCE) as GeoJSONSource | undefined)?.setData(labels);
  }, [map, styleVersion, lines, labels]);

  const box = useMemo(() => bounds(days), [days]);
  useEffect(() => {
    if (!map || styleVersion === 0 || !box) return;
    map.fitBounds(box, { padding: 40, animate: false, maxZoom: 14 });
  }, [map, styleVersion, box]);

  return null;
}

/** The days of a trip on the map: each in its own line style, each with a "Day N" label. */
export function TripMap({ days, missing }: { days: DayLine[]; missing: boolean }) {
  const t = useTranslations('trips');
  return (
    <section aria-label={t('map.label')} className="flex flex-col gap-2">
      <div className="h-80 overflow-hidden rounded-lg border border-border">
        <MapView className="h-full w-full">
          <TripLayers days={days} />
        </MapView>
      </div>
      {days.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold">{t('map.legend')}</h3>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {days.map((day, index) => {
              const style = dayStyle(index);
              return (
                <li key={day.day} className="flex items-center gap-2" data-style={style}>
                  <svg width="32" height="8" aria-hidden="true">
                    <line
                      x1="2"
                      y1="4"
                      x2="30"
                      y2="4"
                      stroke="#C2410C"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray={
                        style === 'dashed' ? '8 5' : style === 'dotted' ? '0.5 6' : undefined
                      }
                    />
                  </svg>
                  {t('map.legendItem', { day: day.day, style: t(`map.${style}`) })}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {missing ? <p className="text-sm text-text-muted">{t('map.missing')}</p> : null}
    </section>
  );
}

'use client';

import { SATELLITE_ATTRIBUTION, SATELLITE_LAYER_ID } from '@montaro/map-style';
import { IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { InfoIcon } from './icons';
import { useMap } from './MapContext';

/** Whether the satellite base map (#643) is in the style and visible. */
function useSatelliteShown(): boolean {
  const { map } = useMap();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!map) return;
    const update = () => {
      const visible =
        map.getLayer(SATELLITE_LAYER_ID) !== undefined &&
        map.getLayoutProperty(SATELLITE_LAYER_ID, 'visibility') !== 'none';
      setShown(visible);
    };
    update();
    map.on('styledata', update);
    return () => {
      map.off('styledata', update);
    };
  }, [map]);
  return shown;
}

/**
 * Compact attribution with every text from the configuration (OSM: ODbL). Collapsed, the texts stay
 * on one truncated line; the button shows all of them. While the satellite map is shown, the EOX
 * text it requires (CC BY 4.0) is added.
 */
export function MapAttribution({
  texts,
  glass = false,
}: {
  texts: readonly string[];
  /** A small opaque label in a corner of the full-screen map. */
  glass?: boolean;
}) {
  const t = useTranslations('map');
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const satellite = useSatelliteShown();
  const all = satellite ? [...texts, SATELLITE_ATTRIBUTION] : texts;
  if (all.length === 0) return null;
  return (
    <div
      className={
        glass
          ? 'flex items-center gap-0.5 rounded-control bg-surface/95 pl-2 text-[11px] text-text-muted shadow-raised'
          : 'flex items-end gap-1 rounded-md bg-surface/90 pl-2 text-xs text-text shadow-sm'
      }
    >
      <p
        id={id}
        className={
          expanded ? 'max-w-80 py-2 whitespace-normal' : 'max-w-48 truncate py-3 sm:max-w-80'
        }
      >
        {all.map((text, index) => (
          <span key={text}>
            {index > 0 ? <span aria-hidden="true"> | </span> : null}
            <span>{text}</span>
          </span>
        ))}
      </p>
      <IconButton
        label={t(expanded ? 'attribution.hide' : 'attribution.show')}
        icon={<InfoIcon />}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded((value) => !value)}
      />
    </div>
  );
}

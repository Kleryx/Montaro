'use client';

import {
  ATTRIBUTION_METADATA_KEY,
  SATELLITE_LAYER_ID,
  satelliteAttribution,
} from '@montaro/map-style';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { InfoIcon } from './icons';
import { useMap } from './MapContext';

/**
 * Texts that visible layers require: the satellite base map (#643, #644: Copernicus with the
 * mosaic's year, else EOX) and every layer that carries
 * its own text in `metadata["montaro:attribution"]`, like the ECMWF weather (#647).
 */
function useLayerAttributions(): string[] {
  const { map } = useMap();
  const [texts, setTexts] = useState<string[]>([]);
  useEffect(() => {
    if (!map) return;
    const update = () => {
      const next: string[] = [];
      const layers = (() => {
        try {
          return map.getStyle()?.layers ?? [];
        } catch {
          return null; // The style is not loaded yet; `styledata` calls again.
        }
      })();
      if (!layers) return;
      for (const layer of layers) {
        if (map.getLayoutProperty(layer.id, 'visibility') === 'none') continue;
        if (layer.id === SATELLITE_LAYER_ID) {
          // The mosaic's own text from its TileJSON (Copernicus with the year), else the EOX one.
          const source = map.getSource(SATELLITE_LAYER_ID) as { attribution?: string } | undefined;
          next.push(satelliteAttribution(source?.attribution));
        }
        const text = (layer.metadata as Record<string, unknown> | undefined)?.[
          ATTRIBUTION_METADATA_KEY
        ];
        if (typeof text === 'string' && text && !next.includes(text)) next.push(text);
      }
      setTexts((previous) => (previous.join('|') === next.join('|') ? previous : next));
    };
    update();
    map.on('styledata', update);
    map.on('sourcedata', update);
    return () => {
      map.off('styledata', update);
      map.off('sourcedata', update);
    };
  }, [map]);
  return texts;
}

/**
 * Compact attribution with every text from the configuration (OSM: ODbL). Collapsed, the texts stay
 * on one truncated line; the button shows all of them. While the satellite map or the weather is
 * shown, the text its source requires (EOX, ECMWF; CC BY 4.0) is added.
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
  const extra = useLayerAttributions();
  const all = [...texts, ...extra.filter((text) => !texts.includes(text))];
  if (all.length === 0) return null;
  return (
    <div
      className={`flex items-center gap-0.5 rounded bg-surface/85 pl-1.5 text-[10px] leading-none text-text-muted ${
        glass ? 'shadow-sm' : ''
      }`}
    >
      <p
        id={id}
        className={expanded ? 'max-w-72 py-1 leading-snug whitespace-normal' : 'max-w-40 truncate py-1 sm:max-w-60'}
      >
        {all.map((text, index) => (
          <span key={text}>
            {index > 0 ? <span aria-hidden="true"> | </span> : null}
            <span>{text}</span>
          </span>
        ))}
      </p>
      <button
        type="button"
        aria-label={t(expanded ? 'attribution.hide' : 'attribution.show')}
        title={t(expanded ? 'attribution.hide' : 'attribution.show')}
        aria-expanded={expanded}
        aria-controls={id}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus [&_svg]:size-3"
        onClick={() => setExpanded((value) => !value)}
      >
        <InfoIcon />
      </button>
    </div>
  );
}

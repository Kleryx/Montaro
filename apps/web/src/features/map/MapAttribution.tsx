'use client';

import { IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { glassToneClass, useGlassTone } from '@/components/glass';

import { InfoIcon } from './icons';

/**
 * Compact attribution with every text from the configuration (OSM: ODbL). Collapsed, the texts stay
 * on one truncated line; the button shows all of them.
 */
export function MapAttribution({
  texts,
  glass = false,
}: {
  texts: readonly string[];
  /** A clear-glass pill over the full-screen map. */
  glass?: boolean;
}) {
  const t = useTranslations('map');
  const tone = useGlassTone();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  if (texts.length === 0) return null;
  return (
    <div
      className={
        glass
          ? `${glassToneClass(tone)} mt-glass-sheet flex items-end gap-1 rounded-[22px] pl-3 text-xs`
          : 'flex items-end gap-1 rounded-md bg-surface/90 pl-2 text-xs text-text shadow-sm'
      }
    >
      <p
        id={id}
        className={
          expanded ? 'max-w-80 py-2 whitespace-normal' : 'max-w-48 truncate py-3 sm:max-w-80'
        }
      >
        {texts.map((text, index) => (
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

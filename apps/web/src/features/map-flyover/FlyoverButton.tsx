'use client';

import { Button, CubeIcon, Dialog } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';

import { useMapConfig } from '@/features/map';
import { useReducedMotion } from '@/features/map/preferences';
import { TERRAIN_SOURCE } from '@/features/map-terrain/TerrainToggle';
import type { TrailDetail } from '@/features/trail-page/api';

import { buildFlyoverPath } from './flyover';
import { FlyoverPlayer } from './FlyoverPlayer';

/**
 * „Previzualizare 3D”: opens an animated 3D camera along the trail. Disabled, with the reason,
 * when the map has no terrain or the user prefers reduced motion. Nothing for a trail without
 * geometry.
 */
export function FlyoverButton({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('map-flyover');
  const config = useMapConfig();
  const reducedMotion = useReducedMotion();
  const noteId = useId();
  const [open, setOpen] = useState(false);

  const parts = useMemo(() => trail.geometry?.coordinates ?? [], [trail.geometry]);
  const path = useMemo(() => buildFlyoverPath(parts), [parts]);
  if (path.frames.length < 2) return null;

  const hasTerrain = Boolean(config.data?.sources[TERRAIN_SOURCE]);
  let reason: string | null = null;
  if (reducedMotion) reason = t('reducedMotion');
  else if (!config.isPending && !hasTerrain) reason = t('unavailable');
  const disabled = reducedMotion || !hasTerrain;

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        disabled={disabled}
        aria-describedby={reason ? noteId : undefined}
        onClick={() => setOpen(true)}
      >
        <CubeIcon />
        {t('button')}
      </Button>
      {reason ? (
        <span id={noteId} className="max-w-56 text-xs text-text-muted">
          {reason}
        </span>
      ) : null}
      <Dialog
        size="xl"
        open={open}
        onOpenChange={setOpen}
        title={t('title')}
        closeLabel={t('close')}
      >
        {open ? <FlyoverPlayer parts={parts} path={path} /> : null}
      </Dialog>
    </span>
  );
}

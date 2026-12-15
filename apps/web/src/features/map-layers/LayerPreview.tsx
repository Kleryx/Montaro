'use client';

import { cn } from '@montaro/ui';

/**
 * Small pictures of the map in the layers panel, so the user sees what a choice does before
 * choosing (owner, 12.12.2026). They are real captures of the Muntaro map, in `public/map-previews`.
 */
const PREVIEWS = new Set([
  'map',
  'winter',
  'hybrid',
  'relief',
  'contours',
  'protected_areas',
  'slope',
  'trail_heat',
  'photos',
  'shadow',
  'daylight',
]);

export function hasPreview(id: string): boolean {
  return PREVIEWS.has(id);
}

export function previewSrc(id: string): string {
  return `/map-previews/${id}.webp`;
}

/** The square picture next to a switch (48 px, from the 192 px captures of the current map); decorative, the switch has its own name. */
export function LayerThumb({ id, active, className }: { id: string; active: boolean; className?: string }) {
  if (!hasPreview(id)) return <span aria-hidden="true" className={cn('size-12 shrink-0', className)} />;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative size-12 shrink-0 overflow-hidden rounded-lg bg-surface-muted ring-1 transition-shadow duration-200 motion-reduce:transition-none',
        active ? 'ring-focus/50' : 'ring-border',
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static pictures */}
      <img src={previewSrc(id)} alt="" width={96} height={96} loading="lazy" className="size-full object-cover" />
    </span>
  );
}

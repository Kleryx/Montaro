'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { formatCoordinates, markerLabel } from './coords';
import { failedPoint } from './errors';
import { usePlannerStore } from './store';

/** The accessible alternative to the map: the points in order, with move up, move down and delete; also draggable. */
export function WaypointList() {
  const t = useTranslations('planner');
  const waypoints = usePlannerStore((state) => state.waypoints);
  const error = usePlannerStore((state) => state.error);
  const reorderWaypoint = usePlannerStore((state) => state.reorderWaypoint);
  const removeWaypoint = usePlannerStore((state) => state.removeWaypoint);

  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const total = waypoints.length;

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= total) return;
    reorderWaypoint(from, to);
    setAnnouncement(t('points.moved', { from: from + 1, to: to + 1, total }));
  };

  if (waypoints.length === 0) {
    return <p className="text-text-muted">{t('points.empty')}</p>;
  }
  const failedIndex = failedPoint(error);

  return (
    <div className="space-y-2">
    <p className="text-sm text-text-muted">{t('points.dragHint')}</p>
    <p role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
    <ol
      aria-label={t('points.heading')}
      className="divide-y divide-border rounded-md border border-border"
    >
      {waypoints.map((point, index) => {
        const n = index + 1;
        const failed = failedIndex === index;
        return (
          <li
            key={point.id}
            className={`space-y-2 p-3 ${dragOver === index && dragFrom !== index ? 'bg-surface-muted' : ''} ${dragFrom === index ? 'opacity-60' : ''}`}
            data-testid={`waypoint-${n}`}
            draggable
            title={t('points.dragFor', { n })}
            onDragStart={(event) => {
              setDragFrom(index);
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(index));
            }}
            onDragOver={(event) => {
              if (dragFrom === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDragOver(index);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragFrom !== null) move(dragFrom, index);
              setDragFrom(null);
              setDragOver(null);
            }}
            onDragEnd={() => {
              setDragFrom(null);
              setDragOver(null);
            }}
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  failed ? 'bg-critical-strong text-on-critical-strong' : 'bg-brand text-on-brand'
                }`}
              >
                {failed ? '!' : markerLabel(index, total)}
              </span>
              <div className="min-w-0">
                <p className="font-medium">{t('points.item', { n })}</p>
                <p className="text-sm text-text-muted">{formatCoordinates(point)}</p>
                {failed ? (
                  <p className="text-sm font-medium text-critical-text">
                    {t(error?.code === 'invalid_point' ? 'points.invalid' : 'points.unsnappable')}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={index === 0}
                aria-label={t('points.upFor', { n })}
                onClick={() => move(index, index - 1)}
              >
                <span aria-hidden="true">↑ </span>
                {t('points.up')}
              </Button>
              <Button
                variant="secondary"
                disabled={index === total - 1}
                aria-label={t('points.downFor', { n })}
                onClick={() => move(index, index + 1)}
              >
                <span aria-hidden="true">↓ </span>
                {t('points.down')}
              </Button>
              <Button
                variant="secondary"
                aria-label={t('points.removeFor', { n })}
                onClick={() => removeWaypoint(point.id)}
              >
                {t('points.remove')}
              </Button>
            </div>
          </li>
        );
      })}
    </ol>
    </div>
  );
}

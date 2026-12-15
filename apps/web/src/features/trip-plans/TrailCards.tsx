'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { fetchMassifs, type TrailSummary } from '../explore/api';
import { listAreaTrails } from './client';

/** Step "route": first the area, then the trail, both as cards. */
export function TrailCards({
  selectedId,
  onSelect,
  error,
}: {
  selectedId: string | null;
  onSelect: (id: string | null, name: string | null) => void;
  error?: string | undefined;
}) {
  const t = useTranslations('trip-plans');
  const explore = useTranslations('explore.card');
  const [areaId, setAreaId] = useState<string | null>(null);
  const areas = useQuery({
    queryKey: ['trip-plans', 'massifs'],
    queryFn: ({ signal }) => fetchMassifs(signal),
  });
  const trails = useQuery({
    queryKey: ['trip-plans', 'area-trails', areaId],
    queryFn: ({ signal }) => listAreaTrails(areaId ?? '', signal),
    enabled: areaId !== null,
  });

  const card = (on: boolean) =>
    `flex min-h-20 w-full flex-col items-start gap-1 rounded-xl border-2 p-3 text-left ${
      on ? 'border-brand bg-surface-muted' : 'border-border bg-surface'
    }`;
  const unknown = explore('unknown');
  const detail = (trail: TrailSummary) => {
    const length =
      trail.length_m === null ? unknown : explore('lengthKm', { value: (trail.length_m / 1000).toFixed(1) });
    const effort =
      trail.effort === null || !(trail.effort >= 1 && trail.effort <= 4)
        ? unknown
        : explore(`effortValue.${trail.effort}`);
    return `${explore('length')}: ${length} · ${explore('effort')}: ${effort}`;
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold">{t('form.areaStep')}</p>
      {areas.isError ? <p role="alert">{t('errors.areasFailed')}</p> : null}
      {areas.data && areas.data.items.length === 0 ? (
        <p role="status">{t('form.noAreas')}</p>
      ) : null}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {areas.data?.items.map((area) => (
          <li key={area.id}>
            <button
              type="button"
              aria-pressed={areaId === area.id}
              onClick={() => setAreaId(area.id)}
              className={card(areaId === area.id)}
            >
              <span className="font-semibold">{area.name}</span>
              <span className="text-xs text-text-muted">
                {t('form.trailCount', { count: area.trail_count })}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {areaId ? (
        <>
          <p className="text-sm font-semibold">{t('form.trailStep')}</p>
          {trails.isError ? <p role="alert">{t('errors.searchFailed')}</p> : null}
          {trails.data && trails.data.items.length === 0 ? (
            <p role="status">{t('form.noResults')}</p>
          ) : null}
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {trails.data?.items.map((trail) => {
              const on = selectedId === trail.id;
              const photo = trail.cover?.urls.thumb_400;
              return (
                <li key={trail.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => onSelect(trail.id, trail.name)}
                    className={`${card(on)} overflow-hidden`}
                  >
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photo}
                        alt={trail.cover?.alt_text ?? ''}
                        loading="lazy"
                        className="h-28 w-full rounded-lg object-cover"
                      />
                    ) : null}
                    <span className="font-semibold">
                      {trail.name}
                      {on ? <span aria-hidden="true"> ✓</span> : null}
                    </span>
                    <span className="text-xs text-text-muted">{detail(trail)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-critical-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

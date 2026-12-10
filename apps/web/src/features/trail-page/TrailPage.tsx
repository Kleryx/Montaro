'use client';

import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { ApiError } from '@/lib/api';

import { fetchTrail, retiredDetailsSchema, trailKey, type TrailDetail } from './api';
import { type Direction, TrailPageContext, type TrailPageContextValue } from './context';
import type { TrailLoad } from './load';
import { TrailLoadError, TrailLoading, TrailNotFound, TrailRetired } from './States';
import { TrailView } from './TrailView';

function TrailContent({ trail }: { trail: TrailDetail }) {
  const [direction, setDirection] = useState<Direction>('forward');
  const [highlightedDistance, setHighlighted] = useState<number | null>(null);
  const highlightDistance = useCallback((meters: number | null) => setHighlighted(meters), []);
  const [activePoiId, setActivePoiId] = useState<string | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<{ id: string; nonce: number } | null>(null);
  const selectPoi = useCallback(
    (id: string) => setSelectedPoi((previous) => ({ id, nonce: (previous?.nonce ?? 0) + 1 })),
    [],
  );
  const value = useMemo<TrailPageContextValue>(
    () => ({
      trail,
      direction,
      setDirection,
      highlightDistance,
      highlightedDistance,
      activePoiId,
      setActivePoiId,
      selectedPoi,
      selectPoi,
    }),
    [trail, direction, highlightDistance, highlightedDistance, activePoiId, selectedPoi, selectPoi],
  );
  return (
    <TrailPageContext.Provider value={value}>
      <TrailView trail={trail} />
    </TrailPageContext.Provider>
  );
}

/**
 * The trail page. The server renders it from `initial`; when the server could not reach the API
 * (`unavailable`), the browser loads the trail itself.
 */
export function TrailPage({ slug, initial }: { slug: string; initial: TrailLoad }) {
  const query = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => fetchTrail(slug, signal),
    initialData: initial.kind === 'ok' ? initial.trail : undefined,
    enabled: initial.kind !== 'retired' && initial.kind !== 'missing',
  });

  if (initial.kind === 'retired') return <TrailRetired details={initial.details} />;
  if (initial.kind === 'missing') return <TrailNotFound />;
  if (query.data) return <TrailContent trail={query.data} />;
  if (query.error instanceof ApiError) {
    if (query.error.status === 404) return <TrailNotFound />;
    if (query.error.status === 410) {
      const details = retiredDetailsSchema.safeParse(query.error.details);
      return <TrailRetired details={details.success ? details.data : {}} />;
    }
  }
  if (query.isError) return <TrailLoadError onRetry={() => void query.refetch()} />;
  return <TrailLoading />;
}

'use client';

import { useQuery } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';
import { fetchTrail, retiredDetailsSchema, trailKey } from '@/features/trail-page/api';
import type { TrailLoad } from '@/features/trail-page/load';
import {
  TrailLoadError,
  TrailLoading,
  TrailNotFound,
  TrailRetired,
} from '@/features/trail-page/States';

import { TrailCardView } from './TrailCardView';

/** Same loading contract as the trail page: the server value first, the browser when needed. */
export function TrailCardPage({ slug, initial }: { slug: string; initial: TrailLoad }) {
  const query = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => fetchTrail(slug, signal),
    initialData: initial.kind === 'ok' ? initial.trail : undefined,
    enabled: initial.kind !== 'retired' && initial.kind !== 'missing',
  });

  if (initial.kind === 'retired') return <TrailRetired details={initial.details} />;
  if (initial.kind === 'missing') return <TrailNotFound />;
  if (query.data) return <TrailCardView trail={query.data} />;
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

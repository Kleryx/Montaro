import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { ApiError } from '@/lib/api';
import { useIsOffline } from '@/lib/network';

import { fetchTrail, retiredDetails, trailKey, type RetiredDetails, type TrailDetail } from './api';
import { loadOfflineTrail, type OfflineTrail } from './offline';

export type TrailState =
  | { status: 'loading' }
  | { status: 'online'; trail: TrailDetail }
  | { status: 'offline'; offline: OfflineTrail }
  | { status: 'retired'; details: RetiredDetails }
  | { status: 'notFound' }
  | { status: 'error'; retry(): void };

/**
 * Online data when the API answers; data saved on the phone when there is no connection (or the
 * API cannot be reached) and the trail was saved offline. `404` and `410` are never hidden
 * behind saved data.
 */
export function useTrail(slug: string): TrailState {
  const offline = useIsOffline();
  const saved = useMemo(() => loadOfflineTrail(slug), [slug]);
  const query = useQuery({
    queryKey: trailKey(slug),
    queryFn: ({ signal }) => fetchTrail(slug, signal),
  });

  if (query.error instanceof ApiError) {
    if (query.error.status === 404) return { status: 'notFound' };
    if (query.error.status === 410) {
      return { status: 'retired', details: retiredDetails(query.error.details) };
    }
  }
  if (query.data && !(offline && saved)) return { status: 'online', trail: query.data };
  if (saved && (offline || query.isError || query.fetchStatus === 'paused')) {
    return { status: 'offline', offline: saved };
  }
  if (query.isError) return { status: 'error', retry: () => void query.refetch() };
  return { status: 'loading' };
}

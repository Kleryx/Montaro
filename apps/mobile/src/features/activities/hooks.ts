import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useIsOffline } from '@/lib/network';

import { fetchActivitiesPage, fetchActivityDetail, type ActivityDetailData } from './api';
import { getActivitiesService } from './runtime';
import type { Snapshot } from './service';
import { coverageOf, unify, type HistoryItem } from './unify';
import type { TrackPoint } from '../recording/stats';

const POLL_MS = 2000;

/** The device side (local activities and the send queue), re-read while the screen is open. */
function useSnapshot(): { snapshot: Snapshot; refresh(): void } {
  const service = getActivitiesService();
  const [snapshot, setSnapshot] = useState<Snapshot>(() => service.snapshot());
  const refresh = useCallback(() => setSnapshot(service.snapshot()), [service]);
  useEffect(() => {
    service.flush();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [service, refresh]);
  return { snapshot, refresh };
}

export interface HistoryState {
  items: HistoryItem[];
  offline: boolean;
  loading: boolean;
  refreshing: boolean;
  /** The server list failed (not offline): the local list is still shown. */
  error: unknown;
  hasMore: boolean;
  loadMore(): void;
  reload(): void;
  refresh(): void;
}

/** The unified list: device + server, with the sync state of each item. */
export function useHistory(): HistoryState {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const { snapshot, refresh } = useSnapshot();
  const query = useInfiniteQuery({
    queryKey: ['activities', 'list'],
    queryFn: ({ pageParam, signal }) => fetchActivitiesPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? null,
    enabled: !offline,
  });

  const server = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  const hasMore = query.hasNextPage;
  const items = useMemo(
    () =>
      unify({
        local: snapshot.local,
        server,
        ops: snapshot.ops,
        coverage: coverageOf(server, query.data !== undefined, !hasMore),
      }),
    [snapshot, server, query.data, hasMore],
  );

  // Something left the send queue: the server has changed, so read it again.
  const waiting = snapshot.ops.length + snapshot.local.filter((a) => a.post !== null).length;
  const previous = useRef(waiting);
  useEffect(() => {
    if (waiting < previous.current) void queryClient.invalidateQueries({ queryKey: ['activities'] });
    previous.current = waiting;
  }, [waiting, queryClient]);

  return {
    items,
    offline,
    loading: query.isPending && !offline && snapshot.local.length === 0,
    refreshing: query.isRefetching,
    error: query.isError ? query.error : null,
    hasMore,
    loadMore: () => {
      if (hasMore && !query.isFetchingNextPage) void query.fetchNextPage();
    },
    reload: () => void query.refetch(),
    refresh,
  };
}

export interface DetailData {
  server: ActivityDetailData | null;
  serverLoading: boolean;
  serverError: unknown;
  /** The simplified track kept on the device, when the activity was recorded here. */
  localTrack: TrackPoint[] | null;
  reload(): void;
}

export function useActivityDetail(item: HistoryItem | null): DetailData {
  const offline = useIsOffline();
  const service = getActivitiesService();
  const serverId = item?.serverId ?? null;
  const query = useQuery({
    queryKey: ['activities', 'detail', serverId],
    queryFn: ({ signal }) => fetchActivityDetail(serverId as string, signal),
    enabled: serverId !== null && !offline,
  });
  const clientId = item?.clientId ?? null;
  const localTrack = useMemo(() => {
    if (clientId === null) return null;
    const points = service.localTrack(clientId);
    return points.length >= 2 ? points : null;
  }, [service, clientId]);
  return {
    server: query.data ?? null,
    serverLoading: query.isPending && serverId !== null && !offline,
    serverError: query.isError ? query.error : null,
    localTrack,
    reload: () => void query.refetch(),
  };
}

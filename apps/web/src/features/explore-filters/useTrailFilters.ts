'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';

import {
  applyFilters,
  countActive,
  EMPTY_FILTERS,
  hasNear,
  parseFilters,
  type TrailFilters,
} from './filters';

/** The trail filters kept in the URL: reading, changing, resetting. `bbox` and the rest stay. */
export function useTrailFilters() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const params = useMemo(() => new URLSearchParams(searchParams.toString()), [searchParams]);
  const filters = useMemo(() => parseFilters(params), [params]);

  const write = useCallback(
    (next: TrailFilters) => {
      const query = applyFilters(params, next).toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const setFilters = useCallback(
    (patch: Partial<TrailFilters>) => write({ ...filters, ...patch }),
    [filters, write],
  );
  const reset = useCallback(() => write(EMPTY_FILTERS), [write]);

  return {
    filters,
    setFilters,
    reset,
    activeCount: countActive(filters),
    canSortByDistance: hasNear(params),
  };
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';

import { ROUTE_DELAY_MS, type RouteFetcher, startRouting, toPlannerError } from '../scheduler';
import { resetPlanner, usePlannerStore } from '../store';
import { routeFor } from './fixtures';

const store = () => usePlannerStore.getState();

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  resetPlanner();
});
afterEach(() => {
  stop?.();
  vi.useRealTimers();
});

describe('startRouting', () => {
  it('schimbările rapide produc o singură cerere', async () => {
    const fetcher = vi.fn<RouteFetcher>(async (request) =>
      routeFor(request.waypoints.map(({ lon, lat }) => [lon, lat])),
    );
    stop = startRouting({ fetcher });
    store().addWaypoint(25, 45);
    store().addWaypoint(25.1, 45.1);
    await vi.advanceTimersByTimeAsync(ROUTE_DELAY_MS - 50);
    store().addWaypoint(25.2, 45.2);
    expect(store().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(ROUTE_DELAY_MS - 50);
    expect(fetcher).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0].waypoints).toHaveLength(3);
    expect(store().status).toBe('ready');
    expect(store().route?.geometry.coordinates).toHaveLength(3);
  });

  it('anulează cererea veche și ignoră răspunsul ei', async () => {
    const signals: AbortSignal[] = [];
    const fetcher: RouteFetcher = (request, signal) => {
      signals.push(signal);
      const route = routeFor(request.waypoints.map(({ lon, lat }) => [lon, lat]));
      return new Promise((resolve) => setTimeout(() => resolve(route), 1000));
    };
    stop = startRouting({ fetcher });
    store().addWaypoint(25, 45);
    store().addWaypoint(25.1, 45.1);
    await vi.advanceTimersByTimeAsync(ROUTE_DELAY_MS);
    expect(signals).toHaveLength(1);
    store().addWaypoint(25.2, 45.2);
    expect(signals[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(ROUTE_DELAY_MS + 1000);
    expect(signals).toHaveLength(2);
    expect(store().route?.geometry.coordinates).toHaveLength(3);
  });

  it('nu cere nimic cu mai puțin de două puncte', async () => {
    const fetcher = vi.fn<RouteFetcher>();
    stop = startRouting({ fetcher });
    store().addWaypoint(25, 45);
    await vi.advanceTimersByTimeAsync(ROUTE_DELAY_MS * 2);
    expect(fetcher).not.toHaveBeenCalled();
    expect(store().status).toBe('idle');
  });

  it('pune punctele aliniate pe marcatori', async () => {
    const fetcher: RouteFetcher = async () => ({
      ...routeFor([
        [25.001, 45.001],
        [25.101, 45.101],
      ]),
    });
    stop = startRouting({ fetcher });
    store().addWaypoint(25, 45);
    store().addWaypoint(25.1, 45.1);
    await vi.advanceTimersByTimeAsync(ROUTE_DELAY_MS);
    expect(store().waypoints[0]?.snapped).toEqual({ lon: 25.001, lat: 45.001 });
    // The request keeps the points as they were put, not as they were aligned.
    expect(store().waypoints[0]?.lon).toBe(25);
  });

  it('o eroare nu desenează nicio linie și păstrează punctul vinovat', async () => {
    const fetcher: RouteFetcher = async () => {
      throw new ApiError('waypoint_not_snappable', 422, 'x', { index: 1 });
    };
    stop = startRouting({ fetcher });
    store().addWaypoint(25, 45);
    store().addWaypoint(25.1, 45.1);
    await vi.advanceTimersByTimeAsync(ROUTE_DELAY_MS);
    expect(store().status).toBe('error');
    expect(store().route).toBeNull();
    expect(store().error).toEqual({ code: 'waypoint_not_snappable', index: 1 });
  });
});

describe('toPlannerError', () => {
  it('fără rețea înseamnă „offline”', () => {
    expect(toPlannerError(new ApiError('network_error', 0, 'x'))).toEqual({ code: 'offline' });
  });
  it('păstrează codul API-ului', () => {
    expect(toPlannerError(new ApiError('no_route', 422, 'x'))).toEqual({ code: 'no_route' });
    expect(toPlannerError(new Error('boom'))).toEqual({ code: 'unknown' });
  });
});

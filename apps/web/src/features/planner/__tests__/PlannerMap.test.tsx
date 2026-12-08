import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import mapMessages from '../../../../../../packages/i18n/locales/ro/map.json';
import ro from '../../../../../../packages/i18n/locales/ro/planner.json';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { MapView } from '../../map/MapView';
import { FakeMap } from '../../map/__tests__/fakeMaplibre';
import { CONFIG, configHandler } from '../../map/__tests__/helpers';
import { PlannerMap } from '../PlannerMap';
import { resetPlanner, usePlannerStore } from '../store';
import { routeFor } from './fixtures';

/** The fake map, with the parts of MapLibre the planner uses on top of it. */
class PlannerFakeMap extends FakeMap {
  data = new globalThis.Map<string, { features: Array<Record<string, unknown>> }>();
  rendered: unknown[] = [];

  override addSource(id: string, source: unknown): this {
    super.addSource(id, source);
    this.data.set(id, (source as { data: { features: [] } }).data);
    return this;
  }

  override getSource(id: string): unknown {
    return super.getSource(id)
      ? { setData: (data: { features: [] }) => this.data.set(id, data) }
      : undefined;
  }

  queryRenderedFeatures(): unknown[] {
    return this.rendered;
  }
}

vi.mock('maplibre-gl', () => ({ Map: PlannerFakeMap, default: { Map: PlannerFakeMap } }));
vi.mock('../../map/webgl', () => ({ hasWebGL: vi.fn(() => true) }));

const store = () => usePlannerStore.getState();
const coords = () => store().waypoints.map(({ lon, lat }) => [lon, lat]);
const idAt = (index: number) => store().waypoints[index]?.id ?? '';

function pointer(x: number, y: number, lng: number, lat: number, extra: object = {}) {
  return { point: { x, y }, lngLat: { lng, lat }, preventDefault: vi.fn(), ...extra };
}

async function loadedMap(): Promise<PlannerFakeMap> {
  await waitFor(() => expect(FakeMap.instances.length).toBeGreaterThan(0));
  const map = FakeMap.last as PlannerFakeMap;
  act(() => map.fire('style.load'));
  await waitFor(() => expect(map.getLayer('planner-points-circle')).toBeDefined());
  return map;
}

function renderPlannerMap() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ common, map: mapMessages, planner: ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <MapView>
          <PlannerMap />
        </MapView>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const pointsOnMap = (map: PlannerFakeMap) =>
  (map.data.get('planner-points')?.features ?? []).map((feature) => ({
    ...(feature.properties as { label: string; failed: boolean }),
    at: (feature.geometry as { coordinates: number[] }).coordinates,
  }));

beforeEach(() => {
  FakeMap.instances = [];
  resetPlanner();
  server.use(configHandler({ ...CONFIG, glyphs: null }));
});

describe('PlannerMap', () => {
  it('un clic adaugă un punct la final, desenat ca marcator A', async () => {
    renderPlannerMap();
    const map = await loadedMap();
    act(() => map.fire('click', pointer(10, 10, 25.1, 45.1)));
    act(() => map.fire('click', pointer(20, 20, 25.2, 45.2)));
    act(() => map.fire('click', pointer(30, 30, 25.3, 45.3)));
    expect(coords()).toEqual([
      [25.1, 45.1],
      [25.2, 45.2],
      [25.3, 45.3],
    ]);
    expect(pointsOnMap(map).map((point) => point.label)).toEqual(['A', '1', 'B']);
  });

  it('un clic pe un marcator sau pe rută nu adaugă punct', async () => {
    renderPlannerMap();
    const map = await loadedMap();
    map.rendered = [{}];
    act(() => map.fire('click', pointer(10, 10, 25.1, 45.1)));
    expect(coords()).toEqual([]);
  });

  it('tragerea unui marcator mută punctul într-un singur pas', async () => {
    renderPlannerMap();
    const map = await loadedMap();
    act(() => {
      store().addWaypoint(25.1, 45.1);
      store().addWaypoint(25.2, 45.2);
    });
    const id = idAt(0);
    const down = pointer(100, 100, 25.1, 45.1, { features: [{ properties: { id } }] });
    act(() => map.fire('mousedown', down, 'planner-points-circle'));
    expect(down.preventDefault).toHaveBeenCalled();
    act(() => map.fire('mousemove', pointer(140, 100, 25.15, 45.1)));
    expect(pointsOnMap(map)[0]?.at).toEqual([25.15, 45.1]);
    expect(coords()[0]).toEqual([25.1, 45.1]);
    act(() => map.fire('mouseup', pointer(160, 100, 25.17, 45.12)));
    expect(coords()[0]).toEqual([25.17, 45.12]);
    expect(store().past).toHaveLength(3);
    // The click that follows the end of a drag does not add a point.
    act(() => map.fire('click', pointer(160, 100, 25.17, 45.12)));
    expect(store().waypoints).toHaveLength(2);
  });

  it('atingerea unui marcator deschide „Șterge punctul”', async () => {
    const user = userEvent.setup();
    renderPlannerMap();
    const map = await loadedMap();
    act(() => {
      store().addWaypoint(25.1, 45.1);
      store().addWaypoint(25.2, 45.2);
    });
    const id = idAt(1);
    const at = pointer(100, 100, 25.2, 45.2, { features: [{ properties: { id } }] });
    act(() => {
      map.fire('touchstart', at, 'planner-points-circle');
      map.fire('touchend', at);
    });
    expect(screen.getByRole('dialog', { name: 'Punctul 2' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Șterge punctul' }));
    expect(coords()).toEqual([[25.1, 45.1]]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('tragerea liniei rutei inserează un punct între cele două vecine', async () => {
    renderPlannerMap();
    const map = await loadedMap();
    act(() => {
      store().addWaypoint(25.0, 45.0);
      store().addWaypoint(25.4, 45.0);
      store().addWaypoint(25.8, 45.0);
    });
    const line = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((step) => [25 + step * 0.1, 45]);
    act(() => {
      usePlannerStore.setState({
        route: { ...routeFor([[25, 45]]), geometry: { type: 'LineString', coordinates: line } },
        status: 'ready',
      });
    });
    const down = pointer(100, 100, 25.6, 45.0);
    act(() => map.fire('mousedown', down, 'planner-route-hit'));
    act(() => map.fire('mousemove', pointer(120, 60, 25.6, 45.05)));
    act(() => map.fire('mouseup', pointer(120, 60, 25.6, 45.05)));
    expect(coords()).toEqual([
      [25.0, 45.0],
      [25.4, 45.0],
      [25.6, 45.05],
      [25.8, 45.0],
    ]);
  });

  it('punctul care nu poate fi aliniat are marcator roșu cu „!”', async () => {
    renderPlannerMap();
    const map = await loadedMap();
    act(() => {
      store().addWaypoint(25.0, 45.0);
      store().addWaypoint(25.4, 45.0);
      store().setRouting({ status: 'error', error: { code: 'waypoint_not_snappable', index: 1 } });
    });
    expect(pointsOnMap(map).map((point) => point.failed)).toEqual([false, true]);
  });
});

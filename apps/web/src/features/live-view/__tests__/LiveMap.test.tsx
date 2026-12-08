import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import liveView from '../../../../../../packages/i18n/locales/ro/live-view.json';
import mapMessages from '../../../../../../packages/i18n/locales/ro/map.json';
import { API_URL } from '@/lib/api';
import { FakeMap } from '@/features/map/__tests__/fakeMaplibre';
import { server } from '@/test/server';

import { accuracyCircle, lineFeatures, positionPoint } from '../geometry';
import { LiveMap } from '../LiveMap';
import type { PublicLiveShare } from '../schemas';

vi.mock('maplibre-gl', async () => {
  const { FakeMap: Map } = await import('@/features/map/__tests__/fakeMaplibre');
  return { Map, default: { Map } };
});
vi.mock('@/features/map/webgl', () => ({ hasWebGL: () => true }));

const CONFIG = {
  data_version: '2026-12-01T00:00:00Z',
  tiles_base_url: 'https://tiles.test',
  sources: {
    basemap: 'https://tiles.test/basemap',
    trails: null,
    trailheads: null,
    pois: null,
    contours: null,
    terrain: null,
    slope: null,
    alerts: null,
    hazards: null,
    signal: null,
  },
  sprite: null,
  glyphs: null,
  attribution: ['© OpenStreetMap contributors'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

const SHARE: PublicLiveShare = {
  label: 'Tura',
  status: 'active',
  expires_at: '2026-07-14T14:00:00Z',
  last_position: {
    lon: 25.45,
    lat: 45.44,
    accuracy_m: 30,
    recorded_at: '2026-07-14T10:00:00Z',
    battery_pct: 50,
  },
  track: {
    type: 'LineString',
    coordinates: [
      [25.4, 45.4],
      [25.45, 45.44],
    ],
  },
  plan: {
    name: 'Bușteni – Omu',
    geometry: {
      type: 'LineString',
      coordinates: [
        [25.4, 45.4],
        [25.5, 45.5],
      ],
    },
  },
};

function show(share: PublicLiveShare) {
  server.use(http.get(`${API_URL}/api/v1/map/config`, () => HttpResponse.json(CONFIG)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NextIntlClientProvider
      locale="ro"
      messages={{ common, map: mapMessages, 'live-view': liveView }}
    >
      <QueryClientProvider client={client}>
        <LiveMap share={share} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function loadedMap(): Promise<FakeMap> {
  await waitFor(() => expect(FakeMap.instances.length).toBeGreaterThan(0));
  const map = FakeMap.last;
  act(() => map.fire('style.load'));
  return map;
}

type Paint = Record<string, unknown>;
const paintOf = (map: FakeMap, id: string) =>
  (map.getLayer(id) as unknown as { paint: Paint } | undefined)?.paint;

beforeEach(() => {
  FakeMap.instances = [];
});

describe('LiveMap', () => {
  it('adaugă marcatorul, cercul de precizie, traseul și planul, cu stiluri diferite', async () => {
    show(SHARE);
    const map = await loadedMap();
    await waitFor(() => expect(map.getLayer('live-position-dot')).toBeDefined());
    for (const id of [
      'live-plan-line',
      'live-track-line',
      'live-accuracy-fill',
      'live-accuracy-outline',
      'live-position-dot',
    ]) {
      expect(map.getLayer(id), id).toBeDefined();
    }
    expect(paintOf(map, 'live-plan-line')?.['line-dasharray']).toEqual([2, 2]);
    expect(paintOf(map, 'live-track-line')?.['line-dasharray']).toBeUndefined();
    expect(paintOf(map, 'live-plan-line')?.['line-color']).not.toBe(
      paintOf(map, 'live-track-line')?.['line-color'],
    );
  });

  it('centrează harta pe ultima poziție și are buton de recentrare de 44 px', async () => {
    show(SHARE);
    const map = await loadedMap();
    await waitFor(() => expect(map.calls.some(([name]) => name === 'easeTo')).toBe(true));
    const first = map.calls.find(([name]) => name === 'easeTo');
    expect(first?.[1]).toMatchObject({ center: [25.45, 45.44], zoom: 14 });
    expect(screen.getByRole('button', { name: 'Centrează pe ultima poziție' })).toHaveClass(
      'min-h-11',
    );
  });

  it('fără poziție nu pune marcator și nu are buton de recentrare', async () => {
    show({ ...SHARE, last_position: null, track: null, plan: null });
    const map = await loadedMap();
    await waitFor(() => expect(map.getLayer('live-position-dot')).toBeDefined());
    expect(map.calls.some(([name]) => name === 'easeTo')).toBe(false);
    expect(
      screen.queryByRole('button', { name: 'Centrează pe ultima poziție' }),
    ).not.toBeInTheDocument();
  });
});

describe('geometry', () => {
  it('cercul de precizie are raza ceruta și se închide', () => {
    const [feature] = accuracyCircle({
      lon: 25,
      lat: 45,
      accuracy_m: 100,
      recorded_at: '',
      battery_pct: null,
    }).features;
    const ring = (feature?.geometry as { coordinates: [number, number][][] }).coordinates[0] ?? [];
    expect(ring[0]).toEqual(ring.at(-1));
    const east = ring[0] as [number, number];
    // 100 m east of the point: about 0.00127° of longitude at 45°N.
    expect(east[0] - 25).toBeCloseTo(100 / (111_320 * Math.cos((45 * Math.PI) / 180)), 6);
    expect(east[1]).toBeCloseTo(45, 6);
  });

  it('precizia necunoscută sau 0 nu desenează cerc; fără poziție nu există punct', () => {
    const base = { lon: 25, lat: 45, recorded_at: '', battery_pct: null };
    expect(accuracyCircle({ ...base, accuracy_m: null }).features).toEqual([]);
    expect(accuracyCircle({ ...base, accuracy_m: 0 }).features).toEqual([]);
    expect(positionPoint(null).features).toEqual([]);
    expect(lineFeatures(null).features).toEqual([]);
  });
});

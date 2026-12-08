import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import ro from '../../../../../../packages/i18n/locales/ro/trips.json';
import type { Trip } from '../api';
import { TripEditor } from '../TripEditor';

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => router,
}));

type Layer = { id: string; type: string; filter?: unknown; paint?: Record<string, unknown> };
const map = vi.hoisted(() => ({
  layers: {} as Record<string, Layer[]>,
  data: {} as Record<string, { features: { properties: Record<string, unknown> }[] }>,
}));
vi.mock('@/features/map', () => {
  const instance = {
    getSource: (id: string) => ({
      setData: (data: { features: { properties: Record<string, unknown> }[] }) => {
        map.data[id] = data;
      },
    }),
    fitBounds: () => undefined,
    getStyle: () => ({ glyphs: 'https://tiles.example.ro/font/{fontstack}/{range}' }),
  };
  return {
    MapView: ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>,
    useMap: () => ({ map: instance, styleVersion: 1 }),
    useMapLayer: (options: { id: string; layers: Layer[] }) => {
      map.layers[options.id] = options.layers;
    },
  };
});

const api = (path: string) => `${API_URL}/api/v1${path}`;

function planSummary(id: string, name: string) {
  return {
    id,
    name,
    description: null,
    profile: 'hiking',
    stats: {
      length_m: 12000,
      ascent_m: 900,
      descent_m: 300,
      duration_s: 18000,
      min_ele_m: null,
      max_ele_m: null,
    },
    visibility: 'private',
    share_url: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
  };
}

function trailSummary(id: string, slug: string, name: string) {
  return {
    id,
    slug,
    name,
    activity: 'hiking',
    length_m: 10000,
    ascent_m: 700,
    duration_s: null,
    effort: null,
    start: null,
    areas: [],
  };
}

const PLAN = planSummary('p1', 'Bușteni – Babele');
const TRAIL_A = trailSummary('t1', 'babele-omu', 'Babele – Omu');
const TRAIL_B = trailSummary('t2', 'omu-malaiesti', 'Omu – Cabana Mălăiești');

const LINES: Record<string, number[][]> = {
  '/plans/p1': [
    [25.5, 45.4],
    [25.46, 45.4],
  ],
  '/trails/babele-omu': [
    [25.46, 45.4],
    [25.45, 45.44],
  ],
  '/trails/omu-malaiesti': [
    [25.45, 45.44],
    [25.44, 45.45],
  ],
};

function savedTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 'trip-1',
    name: 'Bucegi în trei zile',
    start_date: '2027-07-14',
    days: [
      { day_number: 1, plan: PLAN, trail: null, overnight_poi: null, stats: null, notes: null },
      {
        day_number: 2,
        plan: null,
        trail: TRAIL_A,
        overnight_poi: null,
        stats: null,
        notes: null,
      },
      {
        day_number: 3,
        plan: null,
        trail: TRAIL_B,
        overnight_poi: null,
        stats: null,
        notes: null,
      },
    ],
    totals: { length_m: 32500, ascent_m: 2300, descent_m: 1100, duration_s: null },
    warnings: [],
    ...overrides,
  } as Trip;
}

function serveLists() {
  server.use(
    http.get(api('/plans'), () => HttpResponse.json({ items: [PLAN], next_cursor: null })),
    http.get(api('/me/saved-trails'), () =>
      HttpResponse.json({
        items: [
          { trail: TRAIL_A, saved_at: '2026-12-01T10:00:00Z' },
          { trail: TRAIL_B, saved_at: '2026-12-01T10:00:00Z' },
        ],
        next_cursor: null,
      }),
    ),
    http.get(api('/plans/:id'), ({ params }) =>
      HttpResponse.json({
        ...PLAN,
        waypoints: [],
        geometry: { type: 'LineString', coordinates: LINES[`/plans/${String(params.id)}`] },
      }),
    ),
    http.get(api('/trails/:slug'), ({ params }) =>
      HttpResponse.json({
        id: 'x',
        slug: params.slug,
        geometry: {
          type: 'MultiLineString',
          coordinates: [LINES[`/trails/${String(params.slug)}`]],
        },
      }),
    ),
  );
}

function show(trip: Trip | null = null) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ trips: ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <TripEditor trip={trip} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function addDay(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('button', { name: 'Adaugă o zi' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(await within(dialog).findByRole('button', { name: label }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

beforeEach(() => {
  router.replace.mockReset();
  map.layers = {};
  map.data = {};
});

describe('TripEditor', () => {
  it('creează o tură de 3 zile, trimite cererea corectă și arată totalurile', async () => {
    serveLists();
    let body: unknown = null;
    server.use(
      http.post(api('/trips'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(savedTrip(), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    show();

    await user.type(screen.getByLabelText('Numele turei'), 'Bucegi în trei zile');
    await user.type(screen.getByLabelText('Data de start (opțional)'), '2027-07-14');
    await addDay(user, 'Traseu: Babele – Omu');
    await addDay(user, 'Plan: Bușteni – Babele');
    await addDay(user, 'Traseu: Omu – Cabana Mălăiești');
    // The plan goes first: "Up" on day 2.
    await user.click(screen.getByRole('button', { name: 'Mută ziua 2 mai sus' }));
    await user.type(screen.getByLabelText('Note pentru ziua 3 (opțional)'), 'Apă la Mălăiești');

    // Before saving, the totals are not made up.
    expect(screen.queryByText('Distanță')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descarcă GPX' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Salvează tura' }));

    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toEqual({
      name: 'Bucegi în trei zile',
      start_date: '2027-07-14',
      days: [
        { day_number: 1, plan_id: 'p1', trail_id: null, overnight_poi_id: null, notes: null },
        { day_number: 2, plan_id: null, trail_id: 't1', overnight_poi_id: null, notes: null },
        {
          day_number: 3,
          plan_id: null,
          trail_id: 't2',
          overnight_poi_id: null,
          notes: 'Apă la Mălăiești',
        },
      ],
    });

    const totals = screen.getByRole('region', { name: 'Totaluri' });
    expect(await within(totals).findByText('32,5 km')).toBeInTheDocument();
    expect(within(totals).getByText('2.300 m')).toBeInTheDocument();
    expect(within(totals).getByText('1.100 m')).toBeInTheDocument();
    // An unknown duration is "unknown", never 0.
    expect(within(totals).getByText('necunoscut')).toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith('/trips/trip-1');
    expect(screen.getByRole('button', { name: 'Descarcă GPX' })).toBeEnabled();
  });

  it('nu trimite o tură fără nume și fără zile', async () => {
    let posted = false;
    server.use(
      http.post(api('/trips'), () => {
        posted = true;
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Salvează tura' }));
    expect(screen.getByText('Scrie un nume pentru tură.')).toBeInTheDocument();
    expect(screen.getByText('Adaugă cel puțin o zi.')).toBeInTheDocument();
    expect(posted).toBe(false);
  });

  it('arată eroarea API-ului, nu un succes fals', async () => {
    serveLists();
    server.use(
      http.patch(api('/trips/trip-1'), () =>
        HttpResponse.json(
          { error: { code: 'trip_item_not_found', message: 'x', details: {} } },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    show(savedTrip());
    await user.click(screen.getByRole('button', { name: 'Salvează tura' }));
    expect(
      await screen.findByText(/Un plan, un traseu sau un popas din tură nu mai există/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Tura a fost salvată.')).not.toBeInTheDocument();
  });

  it('avertizează când zilele nu se leagă, cu distanța', () => {
    serveLists();
    show(savedTrip({ warnings: [{ code: 'day_not_connected', day_number: 2, gap_m: 850 }] }));
    expect(screen.getByText('Ziua 2 începe la 850 m de finalul zilei 1.')).toBeInTheDocument();
  });

  it('pe hartă, zilele au stiluri de linie diferite și etichete „Ziua N”', async () => {
    serveLists();
    show(savedTrip());

    await waitFor(() => expect(map.data['trip-days']?.features).toHaveLength(3));
    const lines = map.data['trip-days']?.features.map((feature) => feature.properties);
    expect(lines).toEqual([
      { day: 1, style: 'solid' },
      { day: 2, style: 'dashed' },
      { day: 3, style: 'dotted' },
    ]);
    const labels = map.data['trip-day-labels']?.features.map((feature) => feature.properties.label);
    expect(labels).toEqual(['Ziua 1', 'Ziua 2', 'Ziua 3']);

    // One layer per style, told apart by the dash pattern, not by colour.
    const layers = map.layers['trip-days'] ?? [];
    const byStyle = Object.fromEntries(
      layers
        .filter((layer) => layer.filter)
        .map((layer) => [String((layer.filter as unknown[])[2]), layer.paint?.['line-dasharray']]),
    );
    expect(byStyle).toEqual({ solid: undefined, dashed: [3, 2], dotted: [0.1, 2] });
    const colors = new Set(layers.filter((l) => l.filter).map((l) => l.paint?.['line-color']));
    expect(colors.size).toBe(1);
    expect(map.layers['trip-day-labels']?.[0]).toMatchObject({ type: 'symbol' });

    const legend = screen.getByRole('region', { name: /Harta turei/ });
    expect(within(legend).getByText('Ziua 2: linie întreruptă')).toBeInTheDocument();
  });

  it('selectorul de popas cere și arată doar cabane, refugii și locuri de campare', async () => {
    serveLists();
    let asked: URL | null = null;
    server.use(
      http.get(api('/pois/nearby'), ({ request }) => {
        asked = new URL(request.url);
        return HttpResponse.json({
          items: [
            {
              id: 'h1',
              category: 'alpine_hut',
              name: 'Cabana Omu',
              ele_m: 2505,
              geometry: { type: 'Point', coordinates: [25.46, 45.4] },
              distance_m: 120,
              bearing_deg: 10,
            },
            {
              id: 'v1',
              category: 'viewpoint',
              name: 'Belvedere',
              ele_m: null,
              geometry: { type: 'Point', coordinates: [25.46, 45.4] },
              distance_m: 300,
              bearing_deg: 10,
            },
            {
              id: 's1',
              category: 'shelter',
              name: null,
              ele_m: null,
              geometry: { type: 'Point', coordinates: [25.46, 45.4] },
              distance_m: 1500,
              bearing_deg: 10,
            },
          ],
        });
      }),
    );
    const user = userEvent.setup();
    show(savedTrip());

    const day = screen.getByRole('article', { name: 'Ziua 1' });
    await user.click(within(day).getByRole('button', { name: 'Alege popasul' }));
    const list = await within(day).findByRole('list', { name: 'Locuri de popas pentru noaptea 1' });
    const options = within(list).getAllByRole('button');
    expect(options.map((option) => option.textContent)).toEqual([
      'Cabana Omu · Cabană · la 120 m de finalul zilei',
      'fără nume · Refugiu · la 1,5 km de finalul zilei',
    ]);
    expect(asked).not.toBeNull();
    const params = (asked as unknown as URL).searchParams;
    expect(params.get('categories')).toBe('alpine_hut,wilderness_hut,shelter,camp_site');
    expect(params.get('radius_m')).toBe('2000');
    // The end of day 1 is the last point of its line.
    expect([params.get('lon'), params.get('lat')]).toEqual(['25.46', '45.4']);

    await user.click(options[0] as HTMLElement);
    expect(within(day).getByText('Popas: Cabana Omu · Cabană')).toBeInTheDocument();
    expect(
      within(day).getByText('Verifică direct cu cabana dacă e deschisă și are locuri.'),
    ).toBeInTheDocument();
  });
});

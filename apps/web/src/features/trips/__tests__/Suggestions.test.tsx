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

function savedTrip(days: 1 | 3 = 1): Trip {
  const one = {
    day_number: 1,
    plan: PLAN,
    trail: null,
    overnight_poi: null,
    stats: null,
    notes: null,
  };
  return {
    id: 'trip-1',
    name: 'Bucegi',
    start_date: null,
    days:
      days === 1
        ? [one]
        : [
            one,
            { ...one, day_number: 2, plan: null, trail: TRAIL_A },
            { ...one, day_number: 3, plan: null, trail: TRAIL_B },
          ],
    totals: { length_m: null, ascent_m: null, descent_m: null, duration_s: null },
    warnings: [],
  } as Trip;
}

function serveLines() {
  server.use(
    http.get(api('/plans/:id'), () =>
      HttpResponse.json({
        ...PLAN,
        waypoints: [],
        geometry: { type: 'LineString', coordinates: LINES['/plans/p1'] },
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

function show(trip: Trip | null) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ trips: ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <TripEditor trip={trip} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const DAYS = [
  {
    day_number: 1,
    length_m: 21000,
    ascent_m: 500,
    descent_m: 200,
    duration_s: 21600,
    end_distance_m: 21000,
    overnight_poi: { id: 'h1', name: 'Cabana Omu', category: 'alpine_hut' },
    geometry: [
      [25.5, 45.4, 1000],
      [25.46, 45.4, 1500],
    ],
  },
  {
    day_number: 2,
    length_m: 18000,
    ascent_m: 300,
    descent_m: 600,
    duration_s: 19800,
    end_distance_m: 39000,
    overnight_poi: null,
    geometry: [
      [25.46, 45.4, 1500],
      [25.45, 45.44, 1200],
    ],
  },
];

beforeEach(() => {
  router.replace.mockReset();
  map.layers = {};
  map.data = {};
});

describe('Sugestii de popas', () => {
  it('arată doar cabane, refugii și locuri de campare, cu nota fixă, și alege popasul', async () => {
    serveLines();
    server.use(
      http.get(api('/trips/trip-1/overnight-suggestions'), ({ request }) => {
        expect(new URL(request.url).searchParams.get('day')).toBe('2');
        return HttpResponse.json({
          day_number: 2,
          items: [
            { id: 'h1', name: 'Cabana Omu', category: 'alpine_hut', distance_m: 120, ele_m: 2505 },
            { id: 'v1', name: 'Belvedere', category: 'viewpoint', distance_m: 200, ele_m: null },
            { id: 's1', name: null, category: 'shelter', distance_m: 900, ele_m: null },
          ],
        });
      }),
    );
    const user = userEvent.setup();
    show(savedTrip(3));

    await user.click(screen.getByRole('button', { name: 'Sugestii de popas pentru noaptea 2' }));
    const list = await screen.findByRole('list', { name: 'Sugestii de popas pentru noaptea 2' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(
      'Cabana Omu · Cabană · la 120 m de finalul zilei · altitudine 2.505 m',
    );
    expect(items[1]).toHaveTextContent(
      'fără nume · Refugiu · la 900 m de finalul zilei · altitudine necunoscută',
    );
    expect(screen.queryByText(/Belvedere/)).not.toBeInTheDocument();
    expect(
      screen.getAllByText('Verifică direct cu cabana dacă e deschisă și are locuri.').length,
    ).toBeGreaterThan(0);

    await user.click(within(items[0] as HTMLElement).getByRole('button'));
    expect(screen.getByText('Popas: Cabana Omu · Cabană')).toBeInTheDocument();
  });

  it('înainte de prima salvare cere salvarea turei și nu face cereri', async () => {
    serveLines();
    let asked = false;
    server.use(
      http.get(api('/plans'), () => HttpResponse.json({ items: [PLAN], next_cursor: null })),
      http.get(api('/me/saved-trails'), () => HttpResponse.json({ items: [], next_cursor: null })),
      http.get(api('/trips/:id/overnight-suggestions'), () => {
        asked = true;
        return HttpResponse.json({ day_number: 1, items: [] });
      }),
    );
    const user = userEvent.setup();
    show(null);
    await user.click(screen.getByRole('button', { name: 'Adaugă o zi' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Plan: Bușteni – Babele' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Sugestii de popas pentru noaptea 1' }));
    expect(screen.getByText('Salvează tura ca să vezi sugestiile de popas.')).toBeInTheDocument();
    expect(asked).toBe(false);
  });

  it('arată eroarea când sugestiile nu se încarcă', async () => {
    serveLines();
    server.use(
      http.get(api('/trips/trip-1/overnight-suggestions'), () =>
        HttpResponse.json(
          { error: { code: 'internal', message: 'x', details: {} } },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    show(savedTrip(3));
    await user.click(screen.getByRole('button', { name: 'Sugestii de popas pentru noaptea 1' }));
    expect(
      await screen.findByText('Nu am putut încărca sugestiile de popas.', undefined, {
        timeout: 4000,
      }),
    ).toBeInTheDocument();
  });
});

describe('Împarte automat', () => {
  it('previzualizarea nu schimbă tura; „Aplică” salvează zilele ca planuri și le pune în tură', async () => {
    serveLines();
    let splitBody: unknown = null;
    const created: Array<{ name: string; geometry: unknown }> = [];
    server.use(
      http.post(api('/trips/suggest-split'), async ({ request }) => {
        splitBody = await request.json();
        return HttpResponse.json({ days: DAYS });
      }),
      http.post(api('/plans'), async ({ request }) => {
        const body = (await request.json()) as { name: string; geometry: unknown };
        created.push(body);
        return HttpResponse.json(
          { ...PLAN, id: `new-${created.length}`, name: body.name, waypoints: [], geometry: null },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    show(savedTrip(1));

    await user.click(screen.getByRole('button', { name: 'Împarte automat' }));
    const preview = await screen.findByRole('list', { name: 'Zilele propuse' });
    expect(splitBody).toEqual({ plan_id: 'p1', trail_id: null, target_hours: 6 });
    const days = within(preview).getAllByRole('listitem');
    expect(days).toHaveLength(2);
    expect(days[0]).toHaveTextContent('popas: Cabana Omu · Cabană');
    expect(days[1]).toHaveTextContent('fără popas');
    // Nothing changed yet: still one day, no plan created.
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(created).toHaveLength(0);
    const splitSection = screen.getByRole('region', { name: 'Împarte automat' });
    expect(
      within(splitSection).getByText('Verifică direct cu cabana dacă e deschisă și are locuri.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Aplică împărțirea' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
    expect(created.map((plan) => plan.name)).toEqual([
      'Bușteni – Babele – Ziua 1',
      'Bușteni – Babele – Ziua 2',
    ]);
    expect(screen.getByText('Plan: Bușteni – Babele – Ziua 2')).toBeInTheDocument();
    expect(screen.getByText('Popas: Cabana Omu · Cabană')).toBeInTheDocument();
  });

  it('„Anulează” închide previzualizarea fără să schimbe nimic', async () => {
    serveLines();
    server.use(http.post(api('/trips/suggest-split'), () => HttpResponse.json({ days: DAYS })));
    const user = userEvent.setup();
    show(savedTrip(1));
    await user.click(screen.getByRole('button', { name: 'Împarte automat' }));
    await screen.findByRole('list', { name: 'Zilele propuse' });
    await user.click(screen.getByRole('button', { name: 'Anulează' }));
    expect(screen.queryByRole('list', { name: 'Zilele propuse' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('afișează eroarea clară când traseul nu are altitudini', async () => {
    serveLines();
    server.use(
      http.post(api('/trips/suggest-split'), () =>
        HttpResponse.json(
          { error: { code: 'elevation_unknown', message: 'x', details: {} } },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    show(savedTrip(1));
    await user.click(screen.getByRole('button', { name: 'Împarte automat' }));
    expect(
      await screen.findByText('Traseul nu are altitudini, deci nu putem calcula zilele.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Zilele propuse' })).not.toBeInTheDocument();
  });

  it('nu apare la o tură cu mai multe zile', () => {
    serveLines();
    show(savedTrip(3));
    expect(screen.queryByRole('button', { name: 'Împarte automat' })).not.toBeInTheDocument();
  });
});

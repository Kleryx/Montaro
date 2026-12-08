import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { ExitsMapLayer } from '../ExitsMapLayer';
import { ExitsSection } from '../ExitsSection';
import { useExitsOverlay } from '../store';

const layer = vi.hoisted(() => ({
  options: null as null | {
    id: string;
    source: { data: { features: { properties: { label: string } }[] } };
    layers: { id: string; type: string; paint: Record<string, unknown> }[];
  },
}));
vi.mock('@/features/map', () => ({
  useMap: () => ({ map: null, styleVersion: 0, reducedMotion: false }),
  useMapLayer: (options: NonNullable<typeof layer.options>) => {
    layer.options = options;
  },
}));

const trail = { ...FULL, slug: 'bucegi-cabana-exemplu' };
const URL_EXITS = `${API_URL}/api/v1/trails/bucegi-cabana-exemplu/exits`;
const NOTICE =
  'Variante calculate automat din OpenStreetMap, neverificate pe teren. Nu le folosi fără hartă și fără să verifici condițiile.';

const DATA = {
  computed_at: '2026-12-01T10:00:00Z',
  items: [
    {
      at_distance_m: 4200,
      to: { name: 'Cabana Gura Diham', category: 'alpine_hut' },
      length_m: 3100,
      duration_s: 3600,
      ascent_m: 120,
      geometry: {
        type: 'LineString',
        coordinates: [
          [25.45, 45.4],
          [25.46, 45.41],
        ],
      },
    },
    {
      at_distance_m: 6000,
      to: { name: null, category: 'road' },
      length_m: 800,
      duration_s: null,
      ascent_m: null,
      geometry: {
        type: 'LineString',
        coordinates: [
          [25.47, 45.4],
          [25.48, 45.41],
        ],
      },
    },
  ],
  notice: 'computed_unverified',
};

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <ExitsSection trail={trail} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
  useExitsOverlay.setState({ routes: [] });
  layer.options = null;
});

describe('ExitsSection', () => {
  it('afișează lista și textul fix', async () => {
    server.use(http.get(URL_EXITS, () => HttpResponse.json(DATA)));
    show();
    const list = await screen.findByRole('list', { name: 'Variante de ieșire' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(
      'La km 4,2: spre Cabana Gura Diham (cabană), 3,1 km, ~1 h, urcare 120 m',
    );
    expect(items[1]).toHaveTextContent(
      'La km 6,0: spre necunoscut (drum), 800 m, ~necunoscut, urcare necunoscut m',
    );
    expect(screen.getByText(NOTICE)).toBeVisible();
  });

  it('afișează textul în engleză', async () => {
    server.use(http.get(URL_EXITS, () => HttpResponse.json(DATA)));
    show('en');
    expect(
      await screen.findByText(/At km 4\.2: to Cabana Gura Diham \(alpine hut\)/),
    ).toBeVisible();
    expect(screen.getByText(/not verified on the ground/)).toBeVisible();
  });

  it('comutatorul desenează rutele întrerupte, cu etichetă', async () => {
    server.use(http.get(URL_EXITS, () => HttpResponse.json(DATA)));
    const user = userEvent.setup();
    const { unmount } = show();
    const toggle = await screen.findByRole('checkbox', { name: 'Arată pe hartă' });
    expect(useExitsOverlay.getState().routes).toEqual([]);

    await user.click(toggle);
    const routes = useExitsOverlay.getState().routes;
    expect(routes.map((route) => route.label)).toEqual([
      'Spre Cabana Gura Diham',
      'Spre necunoscut',
    ]);
    expect(routes[0]?.geometry).toEqual(DATA.items[0]?.geometry);

    // The layer inside the map reads the same routes: dashed lines plus a text label.
    render(<ExitsMapLayer />);
    expect(layer.options?.source.data.features.map((f) => f.properties.label)).toEqual([
      'Spre Cabana Gura Diham',
      'Spre necunoscut',
    ]);
    const line = layer.options?.layers.find((item) => item.type === 'line');
    expect(line?.paint['line-dasharray']).toEqual([2, 2]);
    expect(layer.options?.layers.some((item) => item.type === 'symbol')).toBe(true);

    await user.click(toggle);
    expect(useExitsOverlay.getState().routes).toEqual([]);
    await user.click(toggle);
    unmount();
    expect(useExitsOverlay.getState().routes).toEqual([]);
  });

  it('lista goală are mesajul ei și textul fix', async () => {
    server.use(http.get(URL_EXITS, () => HttpResponse.json({ ...DATA, items: [] })));
    show();
    expect(
      await screen.findByText('Nu am găsit variante de ieșire mai scurte decât întoarcerea.'),
    ).toBeVisible();
    expect(screen.getByText(NOTICE)).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('202: reîncearcă la 10 s și afișează lista când e gata', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    server.use(
      http.get(URL_EXITS, () => {
        calls += 1;
        return calls < 3
          ? HttpResponse.json({ status: 'computing' }, { status: 202 })
          : HttpResponse.json(DATA);
      }),
    );
    show();
    expect(await screen.findByText('Variantele se calculează. Reîncerc automat.')).toBeVisible();
    expect(screen.getByText(NOTICE)).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    await waitFor(() => expect(calls).toBe(2));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(await screen.findByRole('list', { name: 'Variante de ieșire' })).toBeVisible();
    expect(calls).toBe(3);
  });

  it('202: se oprește după 6 reîncercări', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    server.use(
      http.get(URL_EXITS, () => {
        calls += 1;
        return HttpResponse.json({ status: 'computing' }, { status: 202 });
      }),
    );
    show();
    await screen.findByText('Variantele se calculează. Reîncerc automat.');
    for (let i = 0; i < 6; i += 1) {
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      await waitFor(() => expect(calls).toBe(i + 2));
    }
    await waitFor(() =>
      expect(screen.getByText('Calculul durează. Revino mai târziu.')).toBeVisible(),
    );
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(calls).toBe(7);
    expect(screen.getByText(NOTICE)).toBeVisible();
  });

  it('eroarea arată un mesaj și textul fix, nu o listă', async () => {
    server.use(
      http.get(URL_EXITS, () =>
        HttpResponse.json({ error: { code: 'x', message: 'x', details: {} } }, { status: 500 }),
      ),
    );
    show();
    expect(await screen.findByText('Variantele de ieșire nu au putut fi încărcate.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeVisible();
    expect(screen.getByText(NOTICE)).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it.each([404, 410])('%i: secțiunea nu se afișează', async (status) => {
    server.use(
      http.get(URL_EXITS, () =>
        HttpResponse.json({ error: { code: 'gone', message: 'x', details: {} } }, { status }),
      ),
    );
    const { container } = show();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

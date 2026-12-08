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

import ro from '../../../../../../packages/i18n/locales/ro/activities.json';
import profileRo from '../../../../../../packages/i18n/locales/ro/trail-profile.json';
import { ActivityDetailPage } from '../ActivityDetail';
import { ACTIVITY_SOURCE } from '../ActivityMap';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => router,
}));

const map = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  bounds: null as unknown,
}));
vi.mock('@/features/map', () => {
  const instance = {
    getSource: (id: string) => ({
      setData: (data: unknown) => {
        map.data[id] = data;
      },
    }),
    fitBounds: (box: unknown) => {
      map.bounds = box;
    },
  };
  return {
    MapView: ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>,
    useMap: () => ({ map: instance, styleVersion: 1 }),
    useMapLayer: (options: { id: string; source: { data: unknown } }) => {
      map.data[options.id] ??= options.source.data;
    },
  };
});

const api = (path: string) => `${API_URL}/api/v1${path}`;

const COORDS = [
  [25.5, 45.4, 900],
  [25.51, 45.41, 1100],
  [25.52, 45.43, 1300],
];

function activity(overrides: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    name: 'Bucegi dimineața',
    type: 'hiking',
    started_at: '2026-07-10T06:00:00Z',
    distance_m: 2400,
    moving_time_s: 5400,
    elapsed_time_s: 6300,
    ascent_m: 410,
    descent_m: 20,
    max_ele_m: 1310,
    visibility: 'private',
    source: 'gpx',
    geometry: { type: 'LineString', coordinates: COORDS },
    profile: { distances_m: [0, 1200, 2400], elevations_m: [900, 1100, 1300] },
    splits: [
      { km: 1, duration_s: 1500, ascent_m: 180 },
      { km: 2, duration_s: 2700, ascent_m: 230 },
    ],
    trail: { slug: 'busteni-babele', name: 'Bușteni – Babele' },
    elevation_source: 'dem',
    notes: null,
    ...overrides,
  };
}

function renderPage(id = 'a1') {
  return render(
    <NextIntlClientProvider
      locale="ro"
      messages={{ activities: ro, 'trail-profile': profileRo }}
      timeZone="Europe/Bucharest"
    >
      <QueryClientProvider client={makeQueryClient()}>
        <ActivityDetailPage id={id} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function serve(current = activity()) {
  const patches: Record<string, unknown>[] = [];
  let state = current;
  server.use(
    http.get(api('/activities/a1'), () => HttpResponse.json(state)),
    http.patch(api('/activities/a1'), async ({ request }) => {
      const patch = (await request.json()) as Record<string, unknown>;
      patches.push(patch);
      state = { ...state, ...patch };
      return HttpResponse.json(state);
    }),
  );
  return patches;
}

beforeEach(() => {
  router.replace.mockReset();
  router.push.mockReset();
  map.data = {};
  map.bounds = null;
});

describe('ActivityDetail', () => {
  it('shows the map, the statistics, the profile and the splits', async () => {
    serve();
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Bucegi dimineața' })).toBeInTheDocument();

    expect(screen.getByTestId('map')).toBeInTheDocument();
    expect(map.data[ACTIVITY_SOURCE]).toMatchObject({
      features: [{ geometry: { type: 'LineString', coordinates: COORDS } }],
    });
    expect(map.bounds).toEqual([25.5, 45.4, 25.52, 45.43]);

    const stats = within(screen.getByTestId('activity-stats'));
    expect(stats.getByText('2,4')).toBeInTheDocument();
    expect(stats.getByText('1 h 30 min')).toBeInTheDocument();
    expect(stats.getByText('1 h 45 min')).toBeInTheDocument();
    expect(stats.getByText('410')).toBeInTheDocument();
    expect(stats.getByText('1.310')).toBeInTheDocument();

    const profile = screen.getByRole('region', { name: ro.profile.title });
    expect(profile.querySelector('svg')).not.toBeNull();
    expect(screen.getByText(ro.profile.source.dem)).toBeInTheDocument();

    const table = screen.getByRole('table', { name: ro.splits.title });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1] as HTMLElement).getByText('25 min')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('45 min')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('230 m')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Bușteni – Babele' })).toHaveAttribute(
      'href',
      '/trails/busteni-babele',
    );
    expect(document.querySelector('[data-slot="personal-records"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="activity-journal"]')).not.toBeNull();
  });

  it('shows unknown values as "necunoscut" and no profile without elevations', async () => {
    serve(
      activity({
        ascent_m: null,
        profile: { distances_m: [0, 2400], elevations_m: [null, null] },
      }),
    );
    renderPage();
    await screen.findByRole('heading', { name: 'Bucegi dimineața' });
    expect(
      within(screen.getByTestId('activity-stats')).getByText('necunoscut'),
    ).toBeInTheDocument();
    expect(screen.getByText(ro.profile.missing)).toBeInTheDocument();
  });

  it('asks before making the activity public', async () => {
    const user = userEvent.setup();
    const patches = serve();
    renderPage();
    await screen.findByRole('heading', { name: 'Bucegi dimineața' });

    expect(screen.getByRole('radio', { name: 'Privat' })).toBeChecked();
    expect(screen.getByText(ro.visibility.link.explain)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Public' }));
    const dialog = await screen.findByRole('dialog', { name: ro.visibility.confirm.title });
    await user.click(within(dialog).getByRole('button', { name: ro.visibility.confirm.cancel }));
    expect(patches).toEqual([]);
    expect(screen.getByRole('radio', { name: 'Privat' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Public' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: ro.visibility.confirm.accept,
      }),
    );
    await waitFor(() => expect(patches).toEqual([{ visibility: 'public' }]));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Public' })).toBeChecked());
  });

  it('changes to "with link" without a confirmation', async () => {
    const user = userEvent.setup();
    const patches = serve();
    renderPage();
    await screen.findByRole('heading', { name: 'Bucegi dimineața' });
    await user.click(screen.getByRole('radio', { name: 'Cu link' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(patches).toEqual([{ visibility: 'link' }]));
  });

  it('shows an error and keeps the old visibility when the change fails', async () => {
    const user = userEvent.setup();
    serve();
    server.use(
      http.patch(api('/activities/a1'), () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    renderPage();
    await screen.findByRole('heading', { name: 'Bucegi dimineața' });
    await user.click(screen.getByRole('radio', { name: 'Cu link' }));
    expect(await screen.findByText(ro.visibility.failed)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Privat' })).toBeChecked();
  });

  it('saves the name and the notes', async () => {
    const user = userEvent.setup();
    const patches = serve();
    renderPage();
    await screen.findByRole('heading', { name: 'Bucegi dimineața' });
    const name = screen.getByLabelText('Nume');
    await user.clear(name);
    await user.type(name, 'Spre Babele');
    await user.type(screen.getByLabelText('Note'), 'Ceață sus.');
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    await waitFor(() => expect(patches).toEqual([{ name: 'Spre Babele', notes: 'Ceață sus.' }]));
    expect(await screen.findByText(ro.edit.saved)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Spre Babele' })).toBeInTheDocument();
  });

  it('deletes only after the confirmation', async () => {
    const user = userEvent.setup();
    serve();
    let deleted = false;
    server.use(
      http.delete(api('/activities/a1'), () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    await screen.findByRole('heading', { name: 'Bucegi dimineața' });
    await user.click(screen.getByRole('button', { name: ro.delete.button }));
    const dialog = await screen.findByRole('dialog');
    expect(deleted).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: ro.delete.confirm }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/activities'));
    expect(deleted).toBe(true);
  });

  it('says when the activity does not exist', async () => {
    server.use(
      http.get(api('/activities/a1'), () =>
        HttpResponse.json({ error: { code: 'not_found', message: 'x' } }, { status: 404 }),
      ),
    );
    renderPage();
    expect(await screen.findByText(ro.detail.notFound)).toBeInTheDocument();
  });

  it('sends anonymous visitors to log in and back', async () => {
    server.use(
      http.get(api('/activities/a1'), () =>
        HttpResponse.json({ error: { code: 'unauthorized', message: 'x' } }, { status: 401 }),
      ),
    );
    renderPage();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/login?next=%2Factivities%2Fa1'),
    );
  });
});

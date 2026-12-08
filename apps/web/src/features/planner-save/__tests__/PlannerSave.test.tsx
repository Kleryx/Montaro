import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/planner-save.json';
import { resetPlanner, usePlannerStore } from '@/features/planner/store';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { PlannerSave } from '../PlannerSave';

const navigation = vi.hoisted(() => ({ assign: vi.fn() }));

vi.mock('../pending', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../pending')>()),
  navigate: navigation.assign,
}));

/** Sets the URL the page is "on", without a reload. */
function visit(query: string) {
  window.history.replaceState(null, '', `/plan${query}`);
}

const PLANS = `${API_URL}/api/v1/plans`;
const LINE = {
  type: 'LineString' as const,
  coordinates: [
    [25.45, 45.4, 1200],
    [25.46, 45.42, 1500],
  ],
};
const STATS = {
  length_m: 4200,
  ascent_m: 310,
  descent_m: 20,
  duration_s: 6000,
  min_ele_m: 1200,
  max_ele_m: 1510,
};

function plan(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    name: 'Bucegi',
    description: null,
    profile: 'hiking',
    waypoints: [
      { lon: 25.45, lat: 45.4 },
      { lon: 25.46, lat: 45.42 },
    ],
    geometry: LINE,
    stats: STATS,
    visibility: 'private',
    share_url: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
    ...overrides,
  };
}

function addPoints() {
  act(() => {
    usePlannerStore.getState().addWaypoint(25.45, 45.4);
    usePlannerStore.getState().addWaypoint(25.46, 45.42);
  });
}

function show() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ 'planner-save': ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <PlannerSave />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  visit('');
  navigation.assign.mockReset();
  window.sessionStorage.clear();
  resetPlanner();
});
afterEach(() => resetPlanner());

describe('PlannerSave', () => {
  it('„Salvează” e dezactivat cu mai puțin de două puncte', () => {
    show();
    expect(screen.getByRole('button', { name: 'Salvează' })).toBeDisabled();
  });

  it('salvează un plan nou cu cererea corectă și deschide planul', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(PLANS, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(plan(), { status: 201 });
      }),
    );
    show();
    addPoints();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    const dialog = screen.getByRole('dialog', { name: 'Salvează planul' });
    expect(dialog).toHaveTextContent('Doar tu poți vedea planul.');
    await user.type(screen.getByLabelText('Nume'), 'Bucegi');
    await user.click(screen.getByRole('radio', { name: 'Oricine are linkul' }));
    expect(dialog).toHaveTextContent('Oricine primește linkul poate vedea planul.');
    await user.click(screen.getByRole('button', { name: 'Salvează', hidden: false }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      name: 'Bucegi',
      description: null,
      profile: 'hiking',
      waypoints: [
        { lon: 25.45, lat: 45.4 },
        { lon: 25.46, lat: 45.42 },
      ],
      geometry: null,
      visibility: 'link',
    });
    expect(await screen.findByText('Planul a fost salvat.')).toBeInTheDocument();
    expect(window.location.search).toBe('?plan=p1');
  });

  it('refuză un nume gol fără să trimită cererea', async () => {
    let called = false;
    server.use(
      http.post(PLANS, () => {
        called = true;
        return HttpResponse.json(plan(), { status: 201 });
      }),
    );
    show();
    addPoints();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    await user.click(screen.getByRole('button', { name: 'Salvează', hidden: false }));
    expect(await screen.findByText(/Numele trebuie să aibă între 1 și 120/)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('anonimul e trimis la autentificare, iar ruta se păstrează în sessionStorage', async () => {
    server.use(
      http.post(PLANS, () =>
        HttpResponse.json(
          { error: { code: 'unauthorized', message: 'No.', details: {} } },
          { status: 401 },
        ),
      ),
    );
    show();
    addPoints();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    await user.type(screen.getByLabelText('Nume'), 'Tura mea');
    await user.click(screen.getByRole('button', { name: 'Salvează', hidden: false }));

    await waitFor(() => expect(navigation.assign).toHaveBeenCalledWith('/login?next=%2Fplan'));
    const stored = JSON.parse(
      window.sessionStorage.getItem('montaro:planner-save:pending') ?? 'null',
    ) as { waypoints: unknown[] };
    expect(stored.waypoints).toHaveLength(2);
  });

  it('după întoarcere, ruta păstrată e încărcată în planificator', async () => {
    window.sessionStorage.setItem(
      'montaro:planner-save:pending',
      JSON.stringify({
        waypoints: [
          { lon: 25.45, lat: 45.4 },
          { lon: 25.46, lat: 45.42 },
        ],
        profile: 'mtb',
      }),
    );
    show();
    await waitFor(() => expect(usePlannerStore.getState().waypoints).toHaveLength(2));
    expect(usePlannerStore.getState().profile).toBe('mtb');
    expect(window.sessionStorage.getItem('montaro:planner-save:pending')).toBeNull();
  });

  it('?plan=<id> încarcă punctele, geometria și profilul', async () => {
    visit('?plan=p1');
    server.use(http.get(`${PLANS}/p1`, () => HttpResponse.json(plan({ profile: 'bicycle' }))));
    show();
    await waitFor(() => expect(usePlannerStore.getState().waypoints).toHaveLength(2));
    const state = usePlannerStore.getState();
    expect(state.loadedGeometry).toEqual(LINE);
    expect(state.profile).toBe('bicycle');
    expect(state.name).toBe('Bucegi');
    expect(screen.getByRole('button', { name: 'Salvează modificările' })).toBeDisabled();
  });

  it('planul altcuiva (404) arată mesajul de acces', async () => {
    visit('?plan=x');
    server.use(
      http.get(`${PLANS}/x`, () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'No.', details: {} } },
          { status: 404 },
        ),
      ),
    );
    show();
    expect(await screen.findByText('Planul nu există sau nu ai acces la el')).toBeInTheDocument();
  });

  it('„Salvează modificările” trimite PATCH după o schimbare', async () => {
    visit('?plan=p1');
    const bodies: unknown[] = [];
    server.use(
      http.get(`${PLANS}/p1`, () => HttpResponse.json(plan())),
      http.patch(`${PLANS}/p1`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(
          plan({
            waypoints: [
              { lon: 25.45, lat: 45.4 },
              { lon: 25.46, lat: 45.42 },
              { lon: 25.47, lat: 45.43 },
            ],
          }),
        );
      }),
    );
    show();
    await waitFor(() => expect(usePlannerStore.getState().waypoints).toHaveLength(2));
    act(() => {
      usePlannerStore.getState().addWaypoint(25.47, 45.43);
    });
    const user = userEvent.setup();
    expect(screen.getByText('Ai modificări nesalvate.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvează modificările' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect((bodies[0] as { waypoints: unknown[] }).waypoints).toHaveLength(3);
    expect(await screen.findByText('Modificările au fost salvate.')).toBeInTheDocument();
    expect(screen.queryByText('Ai modificări nesalvate.')).not.toBeInTheDocument();
  });

  it('avertizează la părăsirea paginii doar cu modificări nesalvate', () => {
    show();
    const event = () => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(event()).toBe(false);
    addPoints();
    expect(event()).toBe(true);
  });

  it('limita de planuri arată mesajul ei', async () => {
    server.use(
      http.post(PLANS, () =>
        HttpResponse.json(
          { error: { code: 'plan_limit_reached', message: 'Limit.', details: {} } },
          { status: 422 },
        ),
      ),
    );
    show();
    addPoints();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    await user.type(screen.getByLabelText('Nume'), 'A');
    await user.click(screen.getByRole('button', { name: 'Salvează', hidden: false }));
    expect(await screen.findByText(/limita de 500 de planuri/)).toBeInTheDocument();
  });
});

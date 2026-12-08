import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/planner.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { PlannerPage } from '../PlannerPage';
import { resetPlanner, usePlannerStore } from '../store';
import { MAX_WAYPOINTS } from '../types';
import { routeFor } from './fixtures';

vi.mock('@/features/map', () => ({
  MapView: () => <div data-testid="map" />,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const ROUTE_URL = `${API_URL}/api/v1/routing/route`;

function renderPlanner(fromTrail: string | null = null) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ planner: ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <PlannerPage fromTrail={fromTrail} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function routeReturns() {
  const bodies: unknown[] = [];
  server.use(
    http.post(ROUTE_URL, async ({ request }) => {
      const body = (await request.json()) as { waypoints: Array<{ lon: number; lat: number }> };
      bodies.push(body);
      return HttpResponse.json(routeFor(body.waypoints.map(({ lon, lat }) => [lon, lat])));
    }),
  );
  return bodies;
}

function routeFails(status: number, code: string, details: Record<string, unknown> = {}) {
  server.use(
    http.post(ROUTE_URL, () =>
      HttpResponse.json({ error: { code, message: code, details } }, { status }),
    ),
  );
}

async function addByCoordinates(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByLabelText('Adaugă punct după coordonate'), text);
  await user.click(screen.getByRole('button', { name: 'Adaugă punct' }));
}

beforeEach(() => {
  resetPlanner();
});

describe('PlannerPage', () => {
  it('planificare doar cu tastatura: coordonate și listă produc o rută', async () => {
    const bodies = routeReturns();
    const user = userEvent.setup();
    renderPlanner();
    expect(screen.getByText('Atinge harta sau adaugă coordonate ca să începi.')).toBeVisible();

    await addByCoordinates(user, '45.4012, 25.4563');
    await addByCoordinates(user, '45.4412, 25.4863');

    const list = screen.getByRole('list', { name: 'Punctele rutei' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('45.40120, 25.45630')).toBeVisible();
    await waitFor(() => expect(screen.getByText('Ruta a fost calculată pe poteci.')).toBeVisible());
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({
      waypoints: [
        { lon: 25.4563, lat: 45.4012 },
        { lon: 25.4863, lat: 45.4412 },
      ],
      profile: 'hiking',
      options: { prefer_marked: true, avoid_roads: true },
    });
    expect(screen.getByText(/© OpenStreetMap contributors/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Jos, punctul 1' }));
    expect(within(screen.getByTestId('waypoint-1')).getByText('45.44120, 25.48630')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Șterge, punctul 1' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('validează coordonatele', async () => {
    const user = userEvent.setup();
    renderPlanner();
    await addByCoordinates(user, 'nu sunt coordonate');
    expect(
      screen.getByText('Coordonate nevalide. Folosește formatul 45.4012, 25.4563.'),
    ).toBeVisible();
    expect(usePlannerStore.getState().waypoints).toHaveLength(0);
  });

  it('schimbarea profilului și a opțiunilor trimite cererea nouă', async () => {
    const bodies = routeReturns();
    const user = userEvent.setup();
    renderPlanner();
    act(() => {
      usePlannerStore.getState().addWaypoint(25.45, 45.4);
      usePlannerStore.getState().addWaypoint(25.48, 45.44);
    });
    await user.click(screen.getByRole('radio', { name: 'MTB' }));
    await user.click(screen.getByRole('switch', { name: 'Evită drumurile' }));
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    expect(bodies.at(-1)).toMatchObject({
      profile: 'mtb',
      options: { prefer_marked: true, avoid_roads: false },
    });
  });

  it('waypoint_not_snappable marchează punctul corect', async () => {
    routeFails(422, 'waypoint_not_snappable', { index: 1 });
    renderPlanner();
    act(() => {
      usePlannerStore.getState().addWaypoint(25.45, 45.4);
      usePlannerStore.getState().addWaypoint(25.9, 45.9);
    });
    expect(await screen.findByText('Punctul 2 e prea departe de o potecă')).toBeVisible();
    const second = screen.getByTestId('waypoint-2');
    expect(within(second).getByText('!')).toBeVisible();
    expect(within(second).getByText('Punctul e prea departe de o potecă')).toBeVisible();
    expect(within(screen.getByTestId('waypoint-1')).queryByText('!')).toBeNull();
    expect(usePlannerStore.getState().route).toBeNull();
  });

  it.each([
    ['no_route', 422, 'Nu există o legătură pe poteci între aceste puncte'],
    ['route_too_long', 422, 'Ruta depășește 300 km'],
    ['routing_unavailable', 503, 'Rutarea nu e disponibilă acum'],
    ['provider_not_configured', 503, 'Rutarea nu e disponibilă acum'],
  ])('%s afișează mesajul lui', async (code, status, message) => {
    routeFails(status, code);
    renderPlanner();
    act(() => {
      usePlannerStore.getState().addWaypoint(25.45, 45.4);
      usePlannerStore.getState().addWaypoint(25.5, 45.5);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('fără internet afișează mesajul și reîncearcă la revenire', async () => {
    server.use(http.post(ROUTE_URL, () => HttpResponse.error()));
    renderPlanner();
    act(() => {
      usePlannerStore.getState().addWaypoint(25.45, 45.4);
      usePlannerStore.getState().addWaypoint(25.5, 45.5);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Planificarea are nevoie de internet',
    );
    routeReturns();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    await waitFor(() => expect(usePlannerStore.getState().status).toBe('ready'));
  });

  it('respectă limita de 50 de puncte și o spune', async () => {
    routeReturns();
    const user = userEvent.setup();
    renderPlanner();
    act(() => {
      for (let index = 0; index < MAX_WAYPOINTS; index += 1) {
        usePlannerStore.getState().addWaypoint(25 + index / 100, 45);
      }
    });
    await addByCoordinates(user, '45.5, 25.5');
    expect(screen.getByText('Ai atins limita de 50 de puncte')).toBeVisible();
    expect(usePlannerStore.getState().waypoints).toHaveLength(MAX_WAYPOINTS);
  });

  it('Anulează, Refă și Șterge tot, cu butoane și scurtături', async () => {
    const user = userEvent.setup();
    renderPlanner();
    const undo = screen.getByRole('button', { name: 'Anulează' });
    expect(undo).toBeDisabled();
    act(() => {
      usePlannerStore.getState().addWaypoint(25.45, 45.4);
    });
    await user.click(undo);
    expect(usePlannerStore.getState().waypoints).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Refă' }));
    expect(usePlannerStore.getState().waypoints).toHaveLength(1);

    await user.keyboard('{Control>}z{/Control}');
    expect(usePlannerStore.getState().waypoints).toHaveLength(0);
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(usePlannerStore.getState().waypoints).toHaveLength(1);
    await user.keyboard('{Control>}z{/Control}');
    await user.keyboard('{Control>}y{/Control}');
    expect(usePlannerStore.getState().waypoints).toHaveLength(1);
    await user.keyboard('{Meta>}z{/Meta}');
    expect(usePlannerStore.getState().waypoints).toHaveLength(0);

    act(() => {
      usePlannerStore.getState().addWaypoint(25.45, 45.4);
    });
    await user.click(screen.getByRole('button', { name: 'Șterge tot' }));
    expect(usePlannerStore.getState().waypoints).toHaveLength(0);
  });

  it('nu fură scurtăturile câmpului de text', async () => {
    const user = userEvent.setup();
    renderPlanner();
    act(() => {
      usePlannerStore.getState().addWaypoint(25.45, 45.4);
    });
    await user.click(screen.getByLabelText('Adaugă punct după coordonate'));
    await user.keyboard('{Control>}z{/Control}');
    expect(usePlannerStore.getState().waypoints).toHaveLength(1);
  });
});

describe('?from_trail', () => {
  const trail = (geometry: unknown) =>
    server.use(
      http.get(`${API_URL}/api/v1/trails/busteni-omu`, () =>
        HttpResponse.json({
          slug: 'busteni-omu',
          name: 'Bușteni – Vârful Omu',
          activity: 'hiking',
          geometry,
        }),
      ),
    );

  it('precompletează startul și finalul traseului', async () => {
    routeReturns();
    trail({
      type: 'LineString',
      coordinates: [
        [25.45, 45.4, 900],
        [25.46, 45.42, 1500],
        [25.456, 45.445, 2505],
      ],
    });
    renderPlanner('busteni-omu');
    await waitFor(() => expect(usePlannerStore.getState().waypoints).toHaveLength(2));
    const { waypoints, name, profile } = usePlannerStore.getState();
    expect(waypoints.map(({ lon, lat }) => [lon, lat])).toEqual([
      [25.45, 45.4],
      [25.456, 45.445],
    ]);
    expect(name).toBe('Bușteni – Vârful Omu');
    expect(profile).toBe('hiking');
    expect(await screen.findByText('Ruta a fost calculată pe poteci.')).toBeVisible();
  });

  it('un traseu fără geometrie nu inventează puncte', async () => {
    trail(null);
    renderPlanner('busteni-omu');
    expect(
      await screen.findByText(
        'Geometria traseului este necunoscută, deci nu putem preîncărca punctele',
      ),
    ).toBeVisible();
    expect(usePlannerStore.getState().waypoints).toHaveLength(0);
  });

  it('afișează eroarea când traseul nu se încarcă', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails/busteni-omu`, () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'x', details: {} } },
          { status: 404 },
        ),
      ),
    );
    renderPlanner('busteni-omu');
    expect(await screen.findByText('Traseul nu s-a putut încărca')).toBeVisible();
  });
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/planner-loop.json';
import { routeFor } from '@/features/planner/__tests__/fixtures';
import { resetPlanner, usePlannerStore } from '@/features/planner/store';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { loopErrorKey, MAX_LOOP_POINTS, PlannerLoop } from '../PlannerLoop';

const LOOP_URL = `${API_URL}/api/v1/routing/loop`;

/** A closed loop of `count` positions starting and ending at the first one. */
function loopLine(count: number): number[][] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / (count - 1)) * 2 * Math.PI;
    return [25.457 + 0.01 * Math.sin(angle), 45.404 + 0.01 * (1 - Math.cos(angle)), 1250];
  });
}

function loopResponse(count = 300, deviation = 4.2) {
  const coordinates = loopLine(count);
  return {
    ...routeFor([[25.457, 45.404]]),
    geometry: { type: 'LineString', coordinates },
    stats: { ...routeFor([]).stats, length_m: 9580 },
    loop_length_deviation_pct: deviation,
  };
}

function renderLoop() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ 'planner-loop': ro }}>
      <PlannerLoop />
    </NextIntlClientProvider>,
  );
}

function recordRequests(answer: () => Response | Promise<Response>) {
  const bodies: Array<Record<string, unknown>> = [];
  server.use(
    http.post(LOOP_URL, async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return answer();
    }),
  );
  return bodies;
}

function withFirstPoint() {
  usePlannerStore.getState().addWaypoint(25.4, 45.3);
}

beforeEach(() => {
  resetPlanner();
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetPlanner();
});

describe('PlannerLoop', () => {
  it('trimite lungimea și primul punct, apoi încarcă în planificator cel mult 20 de puncte', async () => {
    withFirstPoint();
    const bodies = recordRequests(() => HttpResponse.json(loopResponse()));
    renderLoop();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    await waitFor(() => expect(usePlannerStore.getState().waypoints.length).toBeGreaterThan(1));

    expect(bodies).toEqual([
      {
        start: { lon: 25.4, lat: 45.3 },
        target_length_m: 10000,
        profile: 'hiking',
        seed: 0,
      },
    ]);
    const state = usePlannerStore.getState();
    expect(state.waypoints).toHaveLength(MAX_LOOP_POINTS);
    expect(state.waypoints[0]).toMatchObject({ lon: 25.457, lat: 45.404 });
    expect(state.loadedGeometry).toBeNull();
    expect(await screen.findByText(/9,6 km, cu o abatere de 4,2%/)).toBeInTheDocument();
    expect(screen.getByText(/propunere generată automat/)).toBeInTheDocument();
  });

  it('o buclă cu puține puncte se încarcă întreagă', async () => {
    withFirstPoint();
    recordRequests(() => HttpResponse.json(loopResponse(8)));
    renderLoop();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    await waitFor(() => expect(usePlannerStore.getState().waypoints).toHaveLength(8));
  });

  it('„Altă variantă” trimite seed-ul următor, cu același start și aceeași lungime', async () => {
    withFirstPoint();
    const bodies = recordRequests(() => HttpResponse.json(loopResponse()));
    renderLoop();
    const another = screen.getByRole('button', { name: 'Altă variantă' });
    expect(another).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    await waitFor(() => expect(another).toBeEnabled());
    await userEvent.click(another);
    await waitFor(() => expect(bodies).toHaveLength(2));
    await userEvent.click(another);
    await waitFor(() => expect(bodies).toHaveLength(3));

    expect(bodies.map((body) => body.seed)).toEqual([0, 1, 2]);
    // The planner now holds the loop, but the start stays the one first used.
    expect(bodies.map((body) => body.start)).toEqual([
      { lon: 25.4, lat: 45.3 },
      { lon: 25.4, lat: 45.3 },
      { lon: 25.4, lat: 45.3 },
    ]);
    expect(bodies.map((body) => body.target_length_m)).toEqual([10000, 10000, 10000]);
  });

  it('lungimea de pe glisor ajunge în cerere', async () => {
    withFirstPoint();
    const bodies = recordRequests(() => HttpResponse.json(loopResponse()));
    renderLoop();
    const slider = screen.getByRole('slider', { name: 'Lungimea dorită' });
    fireEvent.change(slider, { target: { value: '3' } });
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.target_length_m).toBe(3000);
    expect(slider).toHaveAttribute('min', '3');
    expect(slider).toHaveAttribute('max', '40');
  });

  it('no_loop_found arată mesajul cerut și nu schimbă planul', async () => {
    withFirstPoint();
    recordRequests(() =>
      HttpResponse.json(
        { error: { code: 'no_loop_found', message: 'No loop', details: {} } },
        { status: 422 },
      ),
    );
    renderLoop();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    expect(
      await screen.findByText('Nu am găsit o buclă potrivită. Încearcă altă lungime.'),
    ).toBeInTheDocument();
    expect(usePlannerStore.getState().waypoints).toHaveLength(1);
    expect(screen.queryByText(/propunere generată automat/)).not.toBeInTheDocument();
  });

  it('serviciu neconfigurat: eroare explicită, fără succes fals', async () => {
    withFirstPoint();
    recordRequests(() =>
      HttpResponse.json(
        { error: { code: 'provider_not_configured', message: 'x', details: {} } },
        { status: 503 },
      ),
    );
    renderLoop();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    expect(await screen.findByText('Serviciul de rutare nu este configurat.')).toBeInTheDocument();
    expect(usePlannerStore.getState().waypoints).toHaveLength(1);
  });

  it('un răspuns care nu respectă contractul e o eroare', async () => {
    withFirstPoint();
    recordRequests(() => HttpResponse.json({ geometry: null }));
    renderLoop();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    expect(
      await screen.findByText('Nu am putut genera bucla. Încearcă din nou.'),
    ).toBeInTheDocument();
  });

  it('fără puncte în plan, startul este poziția curentă', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (ok: (position: unknown) => void) =>
          ok({ coords: { longitude: 25.5, latitude: 45.5 } }),
      },
    });
    const bodies = recordRequests(() => HttpResponse.json(loopResponse()));
    renderLoop();
    expect(screen.getByRole('radio', { name: 'Primul punct din plan' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Poziția mea curentă' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.start).toEqual({ lon: 25.5, lat: 45.5 });
  });

  it('poziția refuzată: mesaj explicit și nicio cerere', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        PERMISSION_DENIED: 1,
        getCurrentPosition: (_ok: unknown, fail: (error: unknown) => void) =>
          fail({ code: 1, PERMISSION_DENIED: 1 }),
      },
    });
    const bodies = recordRequests(() => HttpResponse.json(loopResponse()));
    renderLoop();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    expect(await screen.findByText(/Nu am acces la poziția ta/)).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
  });

  it('profilul planificatorului ajunge în cerere', async () => {
    withFirstPoint();
    usePlannerStore.getState().setProfile('running');
    const bodies = recordRequests(() => HttpResponse.json(loopResponse()));
    renderLoop();
    await userEvent.click(screen.getByRole('button', { name: 'Generează o buclă' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.profile).toBe('running');
  });
});

describe('loopErrorKey', () => {
  it.each([
    ['no_loop_found', 'noLoop'],
    ['provider_not_configured', 'notConfigured'],
    ['waypoint_not_snappable', 'startFar'],
    ['routing_unavailable', 'unavailable'],
    ['network_error', 'unavailable'],
    ['altceva', 'failed'],
  ])('%s -> %s', async (code, key) => {
    const { ApiError } = await import('@/lib/api');
    expect(loopErrorKey(new ApiError(code, 422, 'x'))).toBe(key);
  });
});

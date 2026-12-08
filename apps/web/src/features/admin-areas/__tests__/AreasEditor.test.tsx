import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import ro from '../../../../../../packages/i18n/locales/ro/admin-areas.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { AreasEditor } from '../AreasEditor';
import type { Area } from '../schemas';

// The map needs WebGL; a click on this button is a click on the map at 25.1, 45.1.
vi.mock('../AreasMap', () => ({
  AreasMap: ({ onAdd }: { onAdd: (point: [number, number]) => void }) => (
    <button type="button" onClick={() => onAdd([25.1, 45.1])}>
      clic pe hartă
    </button>
  ),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/areas',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const URL_AREAS = `${API_URL}/api/v1/admin/areas`;

const SQUARE = {
  type: 'MultiPolygon',
  coordinates: [
    [
      [
        [25, 45],
        [25.2, 45],
        [25.2, 45.2],
        [25, 45.2],
        [25, 45],
      ],
    ],
  ],
};

function massif(id: string, name: string, over: Partial<Area> = {}): Area {
  return {
    id,
    kind: 'massif',
    name,
    geometry: SQUARE,
    source: 'editor',
    editable: true,
    area_km2: 312.4,
    trail_count: 3,
    updated_at: '2026-12-01T10:00:00Z',
    ...over,
  };
}

const BUCEGI = massif('m1', 'Bucegi');
const OSM = massif('m2', 'Piatra Craiului', { source: 'osm', editable: false, trail_count: null });

function listApi(items: Area[] = [BUCEGI, OSM]) {
  server.use(http.get(URL_AREAS, () => HttpResponse.json({ items })));
}

function mount() {
  render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="Europe/Bucharest"
      messages={{ common, admin, 'admin-areas': ro }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles: ['editor'] }}>
          <AreasEditor />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const apiError = (code: string, status = 422) =>
  HttpResponse.json({ error: { code, message: code, details: {} } }, { status });

async function addCoordinates(lon: string, lat: string) {
  await userEvent.clear(screen.getByLabelText(ro.draw.lon));
  await userEvent.type(screen.getByLabelText(ro.draw.lon), lon);
  await userEvent.clear(screen.getByLabelText(ro.draw.lat));
  await userEvent.type(screen.getByLabelText(ro.draw.lat), lat);
  await userEvent.click(screen.getByRole('button', { name: ro.draw.addPoint }));
}

async function openNew(name = 'Retezat') {
  await userEvent.click(await screen.findByRole('button', { name: ro.new }));
  await userEvent.type(screen.getByLabelText(ro.form.name), name);
}

/** Two corners from the coordinate fields and the third from a click on the map. */
async function drawTriangle() {
  await addCoordinates('25', '45');
  await addCoordinates('25.2', '45');
  await userEvent.click(screen.getByRole('button', { name: 'clic pe hartă' }));
}

describe('lista', () => {
  it('arată masivele, textul despre contur și cere confirmare la ștergere', async () => {
    listApi();
    mount();
    expect(await screen.findByText('Bucegi')).toBeInTheDocument();
    expect(screen.getByText(ro.disclaimer)).toBeInTheDocument();
    expect(screen.getByText(/3 trasee legate/)).toBeInTheDocument();
    // The imported massif cannot be changed and its trails are unknown, not zero.
    expect(screen.getByText(ro.list.trailsUnknown, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Piatra Craiului/ })).not.toBeInTheDocument();
    expect(screen.getByText(ro.list.readOnly)).toBeInTheDocument();
  });

  it('șterge masivul după confirmare și anunță ștergerea', async () => {
    listApi();
    const calls: string[] = [];
    server.use(
      http.delete(`${URL_AREAS}/m1`, () => {
        calls.push('m1');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: ro.list.deleteLabel.replace('{name}', 'Bucegi') }),
    );
    expect(calls).toHaveLength(0);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: ro.delete.confirm }));
    await waitFor(() => expect(calls).toEqual(['m1']));
    expect(await screen.findByText(ro.notice.deleted)).toBeInTheDocument();
  });

  it('o ștergere eșuată arată eroarea, nu un succes', async () => {
    listApi();
    server.use(http.delete(`${URL_AREAS}/m1`, () => apiError('not_found', 404)));
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: ro.list.deleteLabel.replace('{name}', 'Bucegi') }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: ro.delete.confirm }));
    expect(await within(dialog).findByText(ro.errors.not_found, { exact: false })).toBeVisible();
    expect(screen.queryByText(ro.notice.deleted)).not.toBeInTheDocument();
  });

  it('o listă care nu se încarcă arată eroarea', async () => {
    server.use(http.get(URL_AREAS, () => apiError('forbidden', 403)));
    mount();
    expect(await screen.findByText(ro.list.loadFailed)).toBeInTheDocument();
    expect(screen.getByText(ro.errors.forbidden)).toBeInTheDocument();
  });
});

describe('desenul', () => {
  it('produce un MultiPolygon valid, cu inel închis și în sens antiorar', async () => {
    listApi([]);
    const bodies: unknown[] = [];
    server.use(
      http.post(URL_AREAS, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(massif('m9', 'Retezat'), { status: 201 });
      }),
    );
    mount();
    await openNew();
    await drawTriangle();
    expect(screen.getByText(ro.draw.valid)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      name: 'Retezat',
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [25, 45],
              [25.2, 45],
              [25.1, 45.1],
              [25, 45],
            ],
          ],
        ],
      },
    });
    expect(await screen.findByText(ro.notice.created)).toBeInTheDocument();
  });

  it('cu colțurile în sens orar inelul trimis tot e antiorar', async () => {
    listApi([]);
    const bodies: { geometry: { coordinates: number[][][][] } }[] = [];
    server.use(
      http.post(URL_AREAS, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        return HttpResponse.json(massif('m9', 'Retezat'), { status: 201 });
      }),
    );
    mount();
    await openNew();
    await addCoordinates('25', '45');
    await userEvent.click(screen.getByRole('button', { name: 'clic pe hartă' }));
    await addCoordinates('25.2', '45');
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.geometry.coordinates[0]?.[0]).toEqual([
      [25.2, 45],
      [25.1, 45.1],
      [25, 45],
      [25.2, 45],
    ]);
  });

  it('fără contur sau cu nume prea scurt nu se trimite nimic', async () => {
    listApi([]);
    const calls: unknown[] = [];
    server.use(
      http.post(URL_AREAS, async ({ request }) => {
        calls.push(await request.json());
        return HttpResponse.json(massif('m9', 'x'), { status: 201 });
      }),
    );
    mount();
    await openNew('A');
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    expect(await screen.findByText(ro.errors.nameRequired)).toBeInTheDocument();
    expect(screen.getByText(ro.errors.geometryRequired)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('un contur care se intersectează singur nu se poate trimite', async () => {
    listApi([]);
    const calls: unknown[] = [];
    server.use(
      http.post(URL_AREAS, async ({ request }) => {
        calls.push(await request.json());
        return HttpResponse.json(massif('m9', 'x'), { status: 201 });
      }),
    );
    mount();
    await openNew();
    for (const [lon, lat] of [
      ['25', '45'],
      ['25.2', '45.2'],
      ['25.2', '45'],
      ['25', '45.2'],
    ] as const) {
      await addCoordinates(lon, lat);
    }
    expect(screen.getByText(ro.draw.selfIntersecting)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    expect(await screen.findByText(ro.errors.invalid_geometry)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('un punct în afara teritoriului acoperit e semnalat', async () => {
    listApi([]);
    mount();
    await openNew();
    await addCoordinates('2', '48');
    expect(screen.getByText(ro.draw.outsideCoverage)).toBeInTheDocument();
  });

  it('coordonate nevalide nu se adaugă', async () => {
    listApi([]);
    mount();
    await openNew();
    await addCoordinates('200', '45');
    expect(screen.getByText(ro.draw.invalidCoordinates)).toBeInTheDocument();
  });
});

describe('erorile API-ului', () => {
  it.each([
    ['name_taken', ro.errors.name_taken],
    ['area_too_large', ro.errors.area_too_large],
    ['outside_coverage', ro.errors.outside_coverage],
    ['invalid_geometry', ro.errors.invalid_geometry],
  ])('%s se arată lângă câmp și nu se anunță succes', async (code, message) => {
    listApi([]);
    server.use(http.post(URL_AREAS, () => apiError(code)));
    mount();
    await openNew();
    await drawTriangle();
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(ro.notice.created)).not.toBeInTheDocument();
  });

  it('o eroare necunoscută arată mesajul general', async () => {
    listApi([]);
    server.use(http.post(URL_AREAS, () => apiError('boom', 500)));
    mount();
    await openNew();
    await drawTriangle();
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    expect((await screen.findAllByText(ro.errors.generic)).length).toBeGreaterThan(0);
  });
});

describe('editarea', () => {
  it('încarcă conturul existent și trimite doar numele dacă desenul nu s-a schimbat', async () => {
    listApi();
    const bodies: unknown[] = [];
    server.use(
      http.patch(`${URL_AREAS}/m1`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(massif('m1', 'Bucegi Mare'));
      }),
    );
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: ro.list.editLabel.replace('{name}', 'Bucegi') }),
    );
    expect(screen.getByText('4 puncte desenate')).toBeInTheDocument();
    const name = screen.getByLabelText(ro.form.name);
    await userEvent.clear(name);
    await userEvent.type(name, 'Bucegi Mare');
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    await waitFor(() => expect(bodies).toEqual([{ name: 'Bucegi Mare' }]));
    expect(await screen.findByText(ro.notice.updated)).toBeInTheDocument();
  });

  it('trimite noul contur când desenul se schimbă', async () => {
    listApi();
    const bodies: { name?: string; geometry?: { type: string } }[] = [];
    server.use(
      http.patch(`${URL_AREAS}/m1`, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        return HttpResponse.json(BUCEGI);
      }),
    );
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: ro.list.editLabel.replace('{name}', 'Bucegi') }),
    );
    await userEvent.click(screen.getByRole('button', { name: ro.draw.undo }));
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.name).toBe('Bucegi');
    expect(bodies[0]?.geometry?.type).toBe('MultiPolygon');
  });

  it('un contur cu mai multe părți se poate redenumi, fără să fie trimis', async () => {
    const multi = massif('m3', 'Făgăraș', {
      geometry: {
        type: 'MultiPolygon',
        coordinates: [(SQUARE.coordinates as unknown[])[0], (SQUARE.coordinates as unknown[])[0]],
      },
    });
    listApi([multi]);
    const bodies: unknown[] = [];
    server.use(
      http.patch(`${URL_AREAS}/m3`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(multi);
      }),
    );
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: ro.list.editLabel.replace('{name}', 'Făgăraș') }),
    );
    expect(screen.getByText(ro.draw.existingUnsupported)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(ro.form.name), ' Mare');
    await userEvent.click(screen.getByRole('button', { name: ro.form.save }));
    await waitFor(() => expect(bodies).toEqual([{ name: 'Făgăraș Mare' }]));
  });
});

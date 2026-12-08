import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import ro from '../../../../../../packages/i18n/locales/ro/admin-alerts.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AlertForm } from '../AlertForm';
import type { Alert } from '../schemas';

// The map needs WebGL; the drawing logic is the same when points come from the coordinate fields.
vi.mock('../DrawMap', () => ({
  DrawMap: ({ onAdd }: { onAdd: (point: [number, number]) => void }) => (
    <button type="button" onClick={() => onAdd([25, 46])}>
      clic pe hartă
    </button>
  ),
}));

const URL_ALERTS = `${API_URL}/api/v1/admin/alerts`;

const SAVED: Alert = {
  id: 'a1',
  type: 'closure',
  severity: 'warning',
  title: { ro: 'Drum închis', en: null },
  body: { ro: 'Traseul e închis.', en: null },
  source: { name: 'Parcul', url: 'https://parc.ro/a' },
  published_at: '2026-12-01T10:00:00Z',
  valid_from: '2026-12-01T10:00:00Z',
  valid_until: null,
  geometry: { type: 'Point', coordinates: [25, 46] },
  trail_ids: [],
  area_ids: [],
  recurrence: null,
  updated_at: '2026-12-01T10:00:00Z',
};

function mount(props: { alert?: Alert | null; scopeAreaIds?: string[] | null } = {}) {
  const onSaved = vi.fn();
  render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="Europe/Bucharest"
      messages={{ common, admin, 'admin-alerts': ro }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AlertForm
          alert={props.alert ?? null}
          scopeAreaIds={props.scopeAreaIds ?? null}
          onSaved={onSaved}
          onCancel={vi.fn()}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return { onSaved };
}

const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);
const save = () => userEvent.click(screen.getByRole('button', { name: ro.form.save }));
const setDate = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function addPoint(lon: string, lat: string) {
  await userEvent.clear(screen.getByLabelText(ro.draw.lon));
  await userEvent.type(screen.getByLabelText(ro.draw.lon), lon);
  await userEvent.clear(screen.getByLabelText(ro.draw.lat));
  await userEvent.type(screen.getByLabelText(ro.draw.lat), lat);
  await userEvent.click(screen.getByRole('button', { name: ro.draw.addPoint }));
}

async function chooseShape(name: string) {
  await userEvent.click(screen.getByRole('radio', { name }));
}

async function fillValid() {
  await type(ro.form.titleRo, 'Drum închis');
  await type(ro.form.bodyRo, 'Traseul e închis.');
  await type(ro.form.sourceName, 'Parcul');
  await type(ro.form.sourceUrl, 'https://parc.ro/a');
  await chooseShape(ro.draw.point);
  await userEvent.click(screen.getByRole('button', { name: 'clic pe hartă' }));
}

function captureCreate(status = 201, body: Alert = SAVED) {
  const calls: unknown[] = [];
  server.use(
    http.post(URL_ALERTS, async ({ request }) => {
      calls.push(await request.json());
      return HttpResponse.json(body, { status });
    }),
  );
  return calls;
}

const apiError = (code: string, status = 422) =>
  HttpResponse.json({ error: { code, message: code, details: {} } }, { status });

describe('validare locală', () => {
  it('fără sursă nu se trimite nimic și erorile apar lângă câmpuri', async () => {
    const calls = captureCreate();
    mount();
    await type(ro.form.titleRo, 'Drum închis');
    await type(ro.form.bodyRo, 'Traseul e închis.');
    await chooseShape(ro.draw.point);
    await userEvent.click(screen.getByRole('button', { name: 'clic pe hartă' }));
    await save();
    expect(await screen.findByText(ro.errors.sourceNameRequired)).toBeInTheDocument();
    expect(screen.getByText(ro.errors.sourceUrlRequired)).toBeInTheDocument();
    expect(screen.getByLabelText(ro.form.sourceName)).toHaveAttribute('aria-invalid', 'true');
    expect(calls).toHaveLength(0);
  });

  it('adresa sursei trebuie să fie https', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    await userEvent.clear(screen.getByLabelText(ro.form.sourceUrl));
    await type(ro.form.sourceUrl, 'http://parc.ro/a');
    await save();
    expect(await screen.findByText(ro.errors.sourceUrlRequired)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('data de încheiere nu poate fi înaintea celei de început', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    setDate(ro.form.validFrom, '2026-12-05T10:00');
    setDate(ro.form.validUntil, '2026-12-04T10:00');
    await save();
    expect(await screen.findByText(ro.errors.invalidValidity)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('data publicării nu poate fi în viitor', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    setDate(ro.form.publishedAt, '2099-01-01T10:00');
    await save();
    expect(await screen.findByText(ro.errors.publishedFuture)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('fără desen nu se salvează', async () => {
    const calls = captureCreate();
    mount();
    await type(ro.form.titleRo, 'Drum închis');
    await type(ro.form.bodyRo, 'Traseul e închis.');
    await type(ro.form.sourceName, 'Parcul');
    await type(ro.form.sourceUrl, 'https://parc.ro/a');
    await save();
    expect(await screen.findByText(ro.errors.geometryRequired)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});

describe('salvare', () => {
  it('trimite alerta completă, cu engleza goală ca null', async () => {
    const calls = captureCreate();
    const { onSaved } = mount();
    await fillValid();
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({
      type: 'closure',
      severity: 'warning',
      title: { ro: 'Drum închis', en: null },
      body: { ro: 'Traseul e închis.', en: null },
      source: { name: 'Parcul', url: 'https://parc.ro/a' },
      valid_until: null,
      geometry: { type: 'Point', coordinates: [25, 46] },
      trail_ids: [],
      area_ids: [],
    });
  });

  it('editarea trimite PATCH pe alerta existentă', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.patch(`${URL_ALERTS}/a1`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(SAVED);
      }),
    );
    const { onSaved } = mount({ alert: SAVED });
    await type(ro.form.titleRo, ' nou');
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(bodies[0]).toMatchObject({ title: { ro: 'Drum închis nou', en: null } });
  });
});

describe('erorile API lângă câmpuri', () => {
  const cases: [string, number, string, () => HTMLElement | null][] = [
    [
      'source_required',
      422,
      ro.errors.source_required,
      () => screen.getByLabelText(ro.form.sourceName),
    ],
    [
      'invalid_validity',
      422,
      ro.errors.invalid_validity,
      () => screen.getByLabelText(ro.form.validUntil),
    ],
    [
      'invalid_geometry',
      422,
      ro.errors.invalid_geometry,
      () => screen.getByRole('group', { name: undefined }) as HTMLElement | null,
    ],
    ['outside_coverage', 422, ro.errors.outside_coverage, () => null],
    ['forbidden', 403, ro.errors.forbidden, () => null],
  ];

  it.each(cases)('%s', async (code, status, message) => {
    server.use(http.post(URL_ALERTS, () => apiError(code, status)));
    mount();
    await fillValid();
    await save();
    expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    expect(screen.getByText(ro.form.fixErrors)).toBeInTheDocument();
    if (code === 'source_required') {
      expect(screen.getByLabelText(ro.form.sourceName)).toHaveAttribute('aria-invalid', 'true');
    }
    if (code === 'invalid_validity') {
      expect(screen.getByLabelText(ro.form.validUntil)).toHaveAttribute('aria-invalid', 'true');
    }
    if (['invalid_geometry', 'outside_coverage', 'forbidden'].includes(code)) {
      const zone = screen.getByText(ro.draw.legend).closest('fieldset') as HTMLElement;
      expect(within(zone).getByText(message)).toBeInTheDocument();
    }
  });

  it('o eroare necunoscută nu afișează succes', async () => {
    server.use(http.post(URL_ALERTS, () => apiError('boom', 500)));
    mount();
    await fillValid();
    await save();
    expect(await screen.findByText(ro.errors.generic)).toBeInTheDocument();
    expect(screen.queryByText(ro.form.saved)).not.toBeInTheDocument();
  });
});

describe('desenul', () => {
  it('produce un punct valid', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    await addPoint('26,5', '45');
    await save();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ geometry: { type: 'Point', coordinates: [26.5, 45] } });
  });

  it('produce o linie validă', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    await chooseShape(ro.draw.line);
    await addPoint('25', '46');
    expect(screen.getByText(ro.draw.needMore.replace('{count}', '2'))).toBeInTheDocument();
    await addPoint('25,5', '46,5');
    await save();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      geometry: {
        type: 'LineString',
        coordinates: [
          [25, 46],
          [25.5, 46.5],
        ],
      },
    });
  });

  it('produce un poligon valid, închis și orientat invers acelor de ceasornic', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    await chooseShape(ro.draw.polygon);
    // Clockwise on purpose: the API gets the ring counter-clockwise.
    await addPoint('25', '46');
    await addPoint('25', '47');
    await addPoint('26', '47');
    await save();
    await waitFor(() => expect(calls).toHaveLength(1));
    const geometry = (calls[0] as { geometry: { type: string; coordinates: number[][][] } })
      .geometry;
    expect(geometry.type).toBe('Polygon');
    const ring = geometry.coordinates[0] as number[][];
    expect(ring).toHaveLength(4);
    expect(ring[0]).toEqual(ring[3]);
    let area = 0;
    for (let k = 0; k < ring.length - 1; k += 1) {
      const [x1, y1] = ring[k] as [number, number];
      const [x2, y2] = ring[k + 1] as [number, number];
      area += x1 * y2 - x2 * y1;
    }
    expect(area).toBeGreaterThan(0);
  });

  it('un poligon care se intersectează singur este refuzat local', async () => {
    const calls = captureCreate();
    mount();
    await fillValid();
    await chooseShape(ro.draw.polygon);
    await addPoint('25', '46');
    await addPoint('26', '47');
    await addPoint('26', '46');
    await addPoint('25', '47');
    expect(screen.getByText(ro.draw.selfIntersecting)).toBeInTheDocument();
    await save();
    expect(await screen.findByText(ro.errors.geometryRequired)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('coordonatele nevalide sau în afara acoperirii sunt semnalate', async () => {
    mount();
    await addPoint('200', '46');
    expect(screen.getByText(ro.draw.invalidCoordinates)).toBeInTheDocument();
    await chooseShape(ro.draw.point);
    await addPoint('10', '40');
    expect(screen.getByText(ro.draw.outsideCoverage)).toBeInTheDocument();
  });
});

describe('previzualizarea', () => {
  it('arată bannerul cu gravitatea, tipul, textul și sursa', async () => {
    mount();
    await type(ro.form.titleRo, 'Drum închis');
    await type(ro.form.bodyRo, 'Traseul e închis.');
    await type(ro.form.sourceName, 'Parcul');
    await type(ro.form.sourceUrl, 'https://parc.ro/a');
    const preview = screen.getByRole('region', { name: ro.preview.title });
    expect(within(preview).getByText(/Avertizare · Închidere: Drum închis/)).toBeInTheDocument();
    expect(within(preview).getByText('Traseul e închis.')).toBeInTheDocument();
    expect(within(preview).getByRole('link', { name: 'Parcul' })).toHaveAttribute(
      'href',
      'https://parc.ro/a',
    );
    expect(within(preview).getByText(/încheierea: necunoscută/)).toBeInTheDocument();
  });

  it('în engleză cade pe română când textul englez lipsește', async () => {
    mount();
    await type(ro.form.titleRo, 'Drum închis');
    await type(ro.form.bodyRo, 'Traseul e închis.');
    await userEvent.click(screen.getByRole('button', { name: ro.preview.en }));
    const preview = screen.getByRole('region', { name: ro.preview.title });
    expect(within(preview).getByText(ro.preview.enFallback)).toBeInTheDocument();
    expect(within(preview).getByText('Traseul e închis.')).toBeInTheDocument();
    await type(ro.form.titleEn, 'Road closed');
    await type(ro.form.bodyEn, 'The trail is closed.');
    expect(within(preview).getByText('The trail is closed.')).toBeInTheDocument();
    expect(within(preview).queryByText(ro.preview.enFallback)).not.toBeInTheDocument();
  });

  it('fără sursă spune că sursa e necunoscută, nu o inventează', () => {
    mount();
    const preview = screen.getByRole('region', { name: ro.preview.title });
    expect(within(preview).getByText(ro.preview.sourceMissing)).toBeInTheDocument();
  });
});

describe('administratorul de zonă', () => {
  const AREA = {
    id: 'area-1',
    name: 'Parcul Test',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [24, 45],
          [24, 47],
          [26, 47],
          [26, 45],
          [24, 45],
        ],
      ],
    },
  };

  it('vede aria și primește avertizare pentru desenul din afara ei', async () => {
    server.use(http.get(`${API_URL}/api/v1/areas/area-1`, () => HttpResponse.json(AREA)));
    mount({ scopeAreaIds: ['area-1'] });
    expect(await screen.findByText(/Parcul Test/)).toBeInTheDocument();
    await chooseShape(ro.draw.point);
    await userEvent.click(screen.getByRole('button', { name: 'clic pe hartă' }));
    expect(await screen.findByText(ro.scope.inside)).toBeInTheDocument();
    await addPoint('29', '47');
    expect(await screen.findByText(ro.scope.outside)).toBeInTheDocument();
  });

  it('dacă aria nu se încarcă, o spune în loc să tacă', async () => {
    server.use(http.get(`${API_URL}/api/v1/areas/area-1`, () => apiError('not_found', 404)));
    mount({ scopeAreaIds: ['area-1'] });
    expect(await screen.findByText(ro.scope.unknown)).toBeInTheDocument();
  });

  it('editorii nu văd mesaje despre arie', () => {
    mount({ scopeAreaIds: null });
    expect(screen.queryByText(ro.scope.title)).not.toBeInTheDocument();
  });
});

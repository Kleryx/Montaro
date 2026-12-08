import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/planner-gpx.json';
import { routeFor } from '@/features/planner/__tests__/fixtures';
import { resetPlanner, usePlannerStore } from '@/features/planner/store';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { gpxFileName, sampleUniform } from '../geometry';
import { PlannerGpx } from '../PlannerGpx';

const PARSE_URL = `${API_URL}/api/v1/gpx/parse`;
const EXPORT_URL = `${API_URL}/api/v1/gpx/export`;

function line(count: number, lon0 = 25.4, lat0 = 45.4): number[][] {
  return Array.from({ length: count }, (_, index) => [
    lon0 + index * 0.001,
    lat0 + index * 0.0005,
    1200 + index,
  ]);
}

const TWO_TRACKS = {
  tracks: [
    {
      name: 'Bucegi, ziua 1',
      geometry: { type: 'LineString', coordinates: line(3) },
      points: 3,
      length_m: 9800,
    },
    {
      name: 'Bucegi, ziua 2',
      geometry: { type: 'LineString', coordinates: line(120, 25.5, 45.5) },
      points: 120,
      length_m: 12400,
    },
  ],
  routes: [],
  waypoints: [],
  warnings: [{ code: 'track_simplified', details: { from_points: 52000, to_points: 18000 } }],
};

function renderGpx() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ 'planner-gpx': ro }}>
      <PlannerGpx />
    </NextIntlClientProvider>,
  );
}

function gpxFile(name = 'tura.gpx') {
  return new File(['<gpx></gpx>'], name, { type: 'application/gpx+xml' });
}

/**
 * Answers the parse request with `payload` and records what was uploaded. The multipart body is not
 * read in the handler (jsdom's `File` does not stream through Node's fetch), so the form fields are
 * captured where the client builds them.
 */
function parseReturns(payload: Record<string, unknown>) {
  const files: string[] = [];
  const fields: Array<[string, string]> = [];
  const append = FormData.prototype.append;
  vi.spyOn(FormData.prototype, 'append').mockImplementation(function (
    this: FormData,
    name: string,
    value: string | Blob,
    filename?: string,
  ) {
    fields.push([name, value instanceof File ? value.name : String(value)]);
    Reflect.apply(append, this, filename === undefined ? [name, value] : [name, value, filename]);
  });
  server.use(
    http.post(PARSE_URL, ({ request }) => {
      files.push(request.headers.get('content-type')?.split(';')[0] ?? '');
      return HttpResponse.json(payload);
    }),
  );
  return { files, fields };
}

async function upload(user: ReturnType<typeof userEvent.setup>, file = gpxFile()) {
  await user.upload(screen.getByLabelText('Fișier GPX de importat'), file);
}

beforeEach(() => {
  resetPlanner();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PlannerGpx – import', () => {
  it('un fișier cu 2 track-uri afișează alegerea și încarcă track-ul ales', async () => {
    const { files, fields } = parseReturns(TWO_TRACKS);
    const user = userEvent.setup();
    renderGpx();

    await upload(user);

    const group = await screen.findByRole('group', {
      name: 'Fișierul are mai multe trasee. Alege unul:',
    });
    expect(group).toBeVisible();
    expect(files).toEqual(['multipart/form-data']);
    expect(fields).toEqual([['file', 'tura.gpx']]);
    expect(screen.getByRole('radio', { name: /Bucegi, ziua 1, 9,8 km, 3 puncte/ })).toBeChecked();
    expect(
      screen.getByText('Traseul a fost simplificat de la 52.000 la 18.000 de puncte.'),
    ).toBeVisible();

    await user.click(screen.getByRole('radio', { name: /Bucegi, ziua 2, 12,4 km, 120 de puncte/ }));
    await user.click(screen.getByRole('button', { name: 'Păstrează geometria exactă' }));

    const state = usePlannerStore.getState();
    expect(state.name).toBe('Bucegi, ziua 2');
    expect(state.loadedGeometry?.coordinates).toEqual(TWO_TRACKS.tracks[1]?.geometry.coordinates);
    expect(
      screen.getByText('Traseul „Bucegi, ziua 2” a fost încărcat în planificator.'),
    ).toBeVisible();
    expect(screen.queryByRole('group', { name: /Alege unul/ })).not.toBeInTheDocument();
  });

  it('„Păstrează geometria exactă” pune linia fixă și startul și finalul ca puncte', async () => {
    parseReturns({ ...TWO_TRACKS, tracks: [TWO_TRACKS.tracks[1]], warnings: [] });
    usePlannerStore.getState().setProfile('mtb');
    const user = userEvent.setup();
    renderGpx();

    await upload(user);
    // A single track: no choice to make.
    await user.click(await screen.findByRole('button', { name: 'Păstrează geometria exactă' }));
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();

    const coordinates = TWO_TRACKS.tracks[1]?.geometry.coordinates ?? [];
    const state = usePlannerStore.getState();
    expect(state.loadedGeometry).toEqual({ type: 'LineString', coordinates });
    expect(state.waypoints.map(({ lon, lat }) => [lon, lat])).toEqual([
      coordinates[0]?.slice(0, 2),
      coordinates.at(-1)?.slice(0, 2),
    ]);
    expect(state.profile).toBe('mtb');
    expect(state.route).toBeNull();
  });

  it('„Aliniază la poteci” pune până la 50 de puncte eșantionate și lasă rutarea normală', async () => {
    parseReturns({ ...TWO_TRACKS, tracks: [TWO_TRACKS.tracks[1]], warnings: [] });
    const user = userEvent.setup();
    renderGpx();
    const revision = usePlannerStore.getState().revision;

    await upload(user);
    await user.click(await screen.findByRole('button', { name: 'Aliniază la poteci' }));

    const coordinates = TWO_TRACKS.tracks[1]?.geometry.coordinates ?? [];
    const state = usePlannerStore.getState();
    expect(state.loadedGeometry).toBeNull();
    expect(state.waypoints).toHaveLength(50);
    expect([state.waypoints[0]?.lon, state.waypoints[0]?.lat]).toEqual(coordinates[0]?.slice(0, 2));
    expect([state.waypoints.at(-1)?.lon, state.waypoints.at(-1)?.lat]).toEqual(
      coordinates.at(-1)?.slice(0, 2),
    );
    expect(state.name).toBe('Bucegi, ziua 2');
    expect(state.revision).toBeGreaterThan(revision);
  });

  it('un track fără nume primește numele fișierului', async () => {
    parseReturns({
      ...TWO_TRACKS,
      tracks: [{ ...TWO_TRACKS.tracks[0], name: null }],
      warnings: [],
    });
    const user = userEvent.setup();
    renderGpx();
    await upload(user, gpxFile('Piatra Craiului.gpx'));
    await user.click(await screen.findByRole('button', { name: 'Aliniază la poteci' }));
    expect(usePlannerStore.getState().name).toBe('Piatra Craiului');
  });

  it.each([
    [413, 'file_too_large', 'Fișierul depășește 10 MB'],
    [422, 'invalid_gpx', 'Fișierul nu e un GPX valid'],
    [422, 'empty_gpx', 'Fișierul nu conține puncte'],
    [500, 'internal_error', 'Importul nu a reușit. Încearcă din nou.'],
  ])('eroarea %i %s are mesajul ei', async (status, code, message) => {
    server.use(
      http.post(PARSE_URL, () =>
        HttpResponse.json({ error: { code, message: code, details: {} } }, { status }),
      ),
    );
    const user = userEvent.setup();
    renderGpx();
    await upload(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(usePlannerStore.getState().waypoints).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Păstrează geometria exactă' })).toBeNull();
  });

  it('413 fără corp JSON (de la proxy) e tot „Fișierul depășește 10 MB”', async () => {
    server.use(http.post(PARSE_URL, () => new HttpResponse('Too large', { status: 413 })));
    const user = userEvent.setup();
    renderGpx();
    await upload(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Fișierul depășește 10 MB');
  });

  it('un fișier doar cu waypoint-uri, fără track sau rută, e „fără puncte”', async () => {
    parseReturns({
      tracks: [],
      routes: [],
      waypoints: [{ name: 'Vârf', lon: 25.4, lat: 45.4, ele_m: 2500 }],
      warnings: [],
    });
    const user = userEvent.setup();
    renderGpx();
    await upload(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Fișierul nu conține puncte');
  });
});

describe('PlannerGpx – export', () => {
  function captureDownload() {
    const downloads: Array<{ name: string; href: string }> = [];
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:gpx', revokeObjectURL: () => {} }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({ name: this.download, href: this.href });
    });
    return downloads;
  }

  function exportReturns() {
    const bodies: unknown[] = [];
    server.use(
      http.post(EXPORT_URL, async ({ request }) => {
        bodies.push(await request.json());
        return new HttpResponse('<gpx version="1.1"></gpx>', {
          headers: { 'Content-Type': 'application/gpx+xml' },
        });
      }),
    );
    return bodies;
  }

  it('fără rută, exportul e dezactivat', () => {
    renderGpx();
    expect(screen.getByRole('button', { name: 'Exportă GPX' })).toBeDisabled();
    expect(screen.getByText('Exportul e disponibil după ce planul are o rută.')).toBeVisible();
  });

  it('trimite geometria și punctele curente și descarcă fișierul cu nume implicit', async () => {
    const bodies = exportReturns();
    const downloads = captureDownload();
    const store = usePlannerStore.getState();
    store.addWaypoint(25.4, 45.4);
    store.addWaypoint(25.5, 45.5);
    const route = routeFor([
      [25.4, 45.4],
      [25.45, 45.45],
      [25.5, 45.5],
    ]);
    usePlannerStore.getState().setRouting({ status: 'ready', route });
    const user = userEvent.setup();
    renderGpx();

    await user.click(screen.getByRole('button', { name: 'Exportă GPX' }));

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(bodies).toEqual([
      {
        name: 'Traseu Montaro',
        geometry: route.geometry,
        waypoints: [
          { lon: 25.4, lat: 45.4 },
          { lon: 25.5, lat: 45.5 },
        ],
      },
    ]);
    expect(downloads[0]).toEqual({ name: 'traseu-montaro.gpx', href: 'blob:gpx' });
  });

  it('un plan încărcat exportă geometria exactă, cu numele planului', async () => {
    const bodies = exportReturns();
    const downloads = captureDownload();
    const coordinates = line(4);
    usePlannerStore.getState().loadPlan({
      name: 'Creasta Făgărașului',
      waypoints: [
        { lon: 25.4, lat: 45.4 },
        { lon: 25.403, lat: 45.4015 },
      ],
      geometry: { type: 'LineString', coordinates },
      profile: 'hiking',
    });
    const user = userEvent.setup();
    renderGpx();

    await user.click(screen.getByRole('button', { name: 'Exportă GPX' }));

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      name: 'Creasta Făgărașului',
      geometry: { type: 'LineString', coordinates },
    });
    expect(downloads[0]?.name).toBe('Creasta Făgărașului.gpx');
  });

  it('un export eșuat arată eroarea, fără descărcare', async () => {
    const downloads = captureDownload();
    server.use(
      http.post(EXPORT_URL, () =>
        HttpResponse.json(
          { error: { code: 'validation_error', message: 'invalid', details: {} } },
          { status: 422 },
        ),
      ),
    );
    usePlannerStore.getState().loadPlan({
      name: 'X',
      waypoints: [],
      geometry: { type: 'LineString', coordinates: line(2) },
      profile: 'hiking',
    });
    const user = userEvent.setup();
    renderGpx();
    await user.click(screen.getByRole('button', { name: 'Exportă GPX' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Exportul nu a reușit. Încearcă din nou.',
    );
    expect(downloads).toHaveLength(0);
  });
});

describe('geometry', () => {
  it('sampleUniform păstrează capetele și cel mult 50 de puncte', () => {
    const coordinates = line(1000);
    const sampled = sampleUniform(coordinates);
    expect(sampled).toHaveLength(50);
    expect(sampled[0]).toEqual(coordinates[0]);
    expect(sampled.at(-1)).toEqual(coordinates.at(-1));
    expect(sampleUniform(line(7))).toHaveLength(7);
  });

  it('gpxFileName scoate caracterele interzise și folosește numele implicit', () => {
    expect(gpxFileName('Vârful: Omu / Babele')).toBe('Vârful Omu Babele.gpx');
    expect(gpxFileName(null)).toBe('traseu-montaro.gpx');
    expect(gpxFileName('  ')).toBe('traseu-montaro.gpx');
  });
});

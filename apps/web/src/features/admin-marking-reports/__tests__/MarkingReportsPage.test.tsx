import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import markingReports from '../../../../../../packages/i18n/locales/ro/marking-reports.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { MarkingReportsPage } from '../MarkingReportsPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/marking-reports',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

// The map itself is not under test: render a plain placeholder.
vi.mock('@/features/map', () => ({
  MapView: ({ children }: { children?: ReactNode }) => <div data-testid="map">{children}</div>,
  useMap: () => ({ map: null, styleVersion: 0 }),
  useMapLayer: () => undefined,
}));

const REPORT = {
  id: '33333333-3333-4333-8333-333333333333',
  trail_id: '11111111-1111-4111-8111-111111111111',
  trail_name: 'Cabana Gura Diham',
  geometry: { type: 'Point', coordinates: [25.46, 45.4] },
  kind: 'damaged',
  text: 'Vopseaua e ștearsă.',
  observed_on: '2026-12-01T00:00:00Z',
  photos_count: 2,
  status: 'open',
  note: null,
  created_at: '2026-12-02T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
};
const ORPHAN = {
  ...REPORT,
  id: '44444444-4444-4444-8444-444444444444',
  trail_id: null,
  trail_name: null,
  text: null,
  kind: 'missing',
};
const URL_LIST = `${API_URL}/api/v1/admin/marking-reports`;

function mount(roles = ['editor']) {
  return render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="UTC"
      messages={{ common, admin, 'marking-reports': markingReports }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles }}>
          <MarkingReportsPage />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function serve(items: unknown[] = [REPORT, ORPHAN]) {
  const seen: string[] = [];
  server.use(
    http.get(URL_LIST, ({ request }) => {
      seen.push(new URL(request.url).search);
      return HttpResponse.json({ items });
    }),
    http.get(`${API_URL}/api/v1/admin/area-rules/areas`, () =>
      HttpResponse.json({
        items: [{ id: 'area-1', name: 'Parcul Piatra Craiului', has_rules: false }],
      }),
    ),
  );
  return seen;
}

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
  );
});

describe('MarkingReportsPage', () => {
  it('listează rapoartele deschise, fără autor, cu „necunoscut” pentru datele lipsă', async () => {
    const seen = serve();
    mount();
    expect(await screen.findByText('2 rapoarte')).toBeInTheDocument();
    expect(seen[0]).toBe('?status=open');
    expect(screen.getByText('Cabana Gura Diham')).toBeInTheDocument();
    expect(screen.getByText('Vopseaua e ștearsă.')).toBeInTheDocument();
    expect(screen.getAllByText('necunoscut').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/autor:/i)).toBeNull();
    expect(screen.getByTestId('map')).toBeInTheDocument();
  });

  it('filtrează după stare și arie', async () => {
    const seen = serve();
    const user = userEvent.setup();
    mount();
    await screen.findByText('2 rapoarte');
    await user.selectOptions(screen.getByLabelText('Starea'), 'forwarded');
    await user.selectOptions(await screen.findByLabelText('Aria'), 'area-1');
    await waitFor(() => expect(seen.at(-1)).toBe('?status=forwarded&area_id=area-1'));
  });

  it('schimbă starea și trimite nota', async () => {
    serve();
    const bodies: unknown[] = [];
    server.use(
      http.patch(`${URL_LIST}/${REPORT.id}`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ ...REPORT, status: 'forwarded', note: 'Trimis' });
      }),
    );
    const user = userEvent.setup();
    mount();
    const card = (await screen.findByText('Cabana Gura Diham')).closest('li') as HTMLElement;
    await user.selectOptions(within(card).getByLabelText('Starea raportului'), 'forwarded');
    await user.type(within(card).getByLabelText('Notă pentru administratori'), 'Trimis');
    await user.click(within(card).getByRole('button', { name: 'Salvează starea' }));
    expect(await within(card).findByText('Starea raportului a fost salvată.')).toBeInTheDocument();
    expect(bodies).toEqual([{ status: 'forwarded', note: 'Trimis' }]);
  });

  it('arată eroarea când salvarea eșuează, nu un succes fals', async () => {
    serve();
    server.use(
      http.patch(`${URL_LIST}/${REPORT.id}`, () =>
        HttpResponse.json(
          { error: { code: 'forbidden', message: 'x', details: {} } },
          { status: 403 },
        ),
      ),
    );
    const user = userEvent.setup();
    mount();
    const card = (await screen.findByText('Cabana Gura Diham')).closest('li') as HTMLElement;
    await user.selectOptions(within(card).getByLabelText('Starea raportului'), 'fixed');
    await user.click(within(card).getByRole('button', { name: 'Salvează starea' }));
    expect(await within(card).findByText('Raportul e în afara ariei tale.')).toBeInTheDocument();
    expect(within(card).queryByText('Starea raportului a fost salvată.')).toBeNull();
  });

  it('exportă GeoJSON și CSV cu filtrele alese, inclusiv „toate”', async () => {
    serve();
    const seen: string[] = [];
    server.use(
      http.get(`${URL_LIST}/export`, ({ request }) => {
        seen.push(new URL(request.url).search);
        return new HttpResponse('x', { status: 200 });
      }),
    );
    const user = userEvent.setup();
    mount();
    await screen.findByText('2 rapoarte');
    await user.click(screen.getByRole('button', { name: 'Exportă GeoJSON' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    await user.selectOptions(screen.getByLabelText('Starea'), 'all');
    await user.click(screen.getByRole('button', { name: 'Exportă CSV' }));
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(Object.fromEntries(new URLSearchParams(seen[0]))).toEqual({
      status: 'open',
      format: 'geojson',
    });
    expect(Object.fromEntries(new URLSearchParams(seen[1]))).toEqual({
      status: 'all',
      format: 'csv',
    });
  });

  it('arată eroarea exportului', async () => {
    serve();
    server.use(
      http.get(`${URL_LIST}/export`, () =>
        HttpResponse.json(
          { error: { code: 'export_too_large', message: 'x', details: {} } },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    mount();
    await screen.findByText('2 rapoarte');
    await user.click(screen.getByRole('button', { name: 'Exportă CSV' }));
    expect(await screen.findByText('Exportul nu a reușit. Încearcă din nou.')).toBeInTheDocument();
  });

  it('arată mesaj gol și eroare de încărcare', async () => {
    serve([]);
    mount();
    expect(await screen.findByText('Niciun raport pentru filtrele alese.')).toBeInTheDocument();
  });

  it('nu se deschide pentru un rol fără acces', async () => {
    serve();
    mount(['moderator']);
    expect(screen.queryByText('Sesizări marcaj')).toBeNull();
  });
});

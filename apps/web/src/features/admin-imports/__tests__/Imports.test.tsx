import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import imports from '../../../../../../packages/i18n/locales/ro/admin-imports.json';
import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { ImportDetail } from '../ImportDetail';
import { ImportsPage } from '../ImportsPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => '/admin/imports',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const BASE = `${API_URL}/api/v1/admin/imports`;

const OK_RUN = {
  id: 'run-ok',
  kind: 'osm',
  status: 'succeeded',
  started_at: '2026-11-30T01:00:00Z',
  finished_at: '2026-11-30T02:10:00Z',
  source_date: '2026-11-29T00:00:00Z',
  error: null,
  main_stats: { trails_loaded: 812, new_trails: 3 },
  issue_counts: { info: 0, warning: 2, error: 1 },
};
const FAILED_RUN = {
  ...OK_RUN,
  id: 'run-failed',
  status: 'failed',
  started_at: '2026-11-23T01:00:00Z',
  finished_at: '2026-11-23T01:05:00Z',
  error: 'Descărcarea a eșuat',
  main_stats: {},
  issue_counts: { info: 0, warning: 0, error: 0 },
};
const DETAIL = {
  ...OK_RUN,
  source_url: 'https://exemplu.ro/romania.osm.pbf',
  source_checksum: 'abc123',
  stats: { trails_loaded: 812, new_trails: 3, pois_by_category: { peak: 9 } },
  issue_codes: ['gap', 'missing_marking'],
};
const GAP = {
  id: 'i1',
  severity: 'error',
  code: 'gap',
  osm_type: 'r',
  osm_id: 123,
  trail_id: 't1',
  trail: { id: 't1', slug: 'creasta-pietrei-craiului', name: 'Creasta Pietrei Craiului' },
  details: { gap_m: 140 },
  created_at: '2026-11-30T02:00:00Z',
};
const MARKING = {
  ...GAP,
  id: 'i2',
  severity: 'warning',
  code: 'missing_marking',
  osm_id: 456,
  trail_id: null,
  trail: null,
  details: null,
};

function mount(children: ReactNode) {
  return render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="UTC"
      messages={{ common, admin, 'admin-imports': imports }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles: ['admin'] }}>
          {children}
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function detailHandlers(report: () => Response) {
  const issueQueries: string[] = [];
  server.use(
    http.get(`${BASE}/run-ok`, () => HttpResponse.json(DETAIL)),
    http.get(`${BASE}/run-ok/issues`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      issueQueries.push(params.toString());
      const severity = params.get('severity');
      const code = params.get('code');
      const items = [GAP, MARKING].filter(
        (i) => (!severity || i.severity === severity) && (!code || i.code === code),
      );
      return HttpResponse.json({ items, next_cursor: null });
    }),
    http.get(`${BASE}/run-ok/report`, report),
  );
  return issueQueries;
}

describe('importuri', () => {
  it('listează rulările cu starea ca text și icon și textul despre program', async () => {
    const seen: string[] = [];
    server.use(
      http.get(BASE, ({ request }) => {
        seen.push(new URL(request.url).search);
        return HttpResponse.json({ items: [OK_RUN, FAILED_RUN], next_cursor: null });
      }),
    );
    mount(<ImportsPage />);
    expect(await screen.findByText(imports.status.succeeded)).toBeInTheDocument();
    const failed = screen.getByText(imports.status.failed);
    expect(
      failed.closest('[data-tone]')?.querySelector('[data-status-icon="failed"]'),
    ).not.toBeNull();
    expect(screen.getByText('Descărcarea a eșuat')).toBeInTheDocument();
    expect(screen.getByText(/lunea la 03:00/)).toBeInTheDocument();
    expect(screen.getByText('montaro-pipelines run-weekly').tagName).toBe('CODE');
    expect(screen.getByText(/1 eroare, 2 avertismente/)).toBeInTheDocument();
    expect(screen.getByText('812')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /Detalii pentru importul/ });
    expect(links[0]).toHaveAttribute('href', '/admin/imports/run-ok');

    await userEvent.selectOptions(screen.getByLabelText(imports.filters.kind), 'dem');
    await waitFor(() => expect(seen.some((s) => s.includes('kind=dem'))).toBe(true));
  });

  it('arată eroarea când lista nu se încarcă', async () => {
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({ error: { code: 'internal_error', message: 'x' } }, { status: 500 }),
      ),
    );
    mount(<ImportsPage />);
    expect(
      await screen.findByText(imports.list.loadFailed, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it('detaliile arată starea, problemele filtrabile cu linkuri și raportul randat', async () => {
    const queries = detailHandlers(() =>
      HttpResponse.json({
        run_id: 'run-ok',
        markdown:
          '# Raport import\n\nAu fost încărcate **812** trasee.\n\n| Cod | Număr |\n| --- | --- |\n| gap | 1 |\n\n- [Relația 123](https://www.openstreetmap.org/relation/123)\n\n<script>alert(1)</script>',
      }),
    );
    const { container } = mount(<ImportDetail id="run-ok" />);

    expect(await screen.findByText(imports.status.succeeded)).toBeInTheDocument();
    expect(screen.getByText('https://exemplu.ro/romania.osm.pbf')).toBeInTheDocument();
    expect(screen.getByText(imports.stats.pois_by_category)).toBeInTheDocument();

    const table = await screen.findByRole('table', { name: imports.issues.title });
    const osm = within(table).getByRole('link', { name: 'Relația 123 pe OpenStreetMap' });
    expect(osm).toHaveAttribute('href', 'https://www.openstreetmap.org/relation/123');
    const trail = within(table).getByRole('link', { name: 'Creasta Pietrei Craiului' });
    expect(trail).toHaveAttribute('href', '/trails/creasta-pietrei-craiului');
    expect(within(table).getByText('missing_marking')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText(imports.filters.severity), 'error');
    await waitFor(() =>
      expect(within(table).queryByText('missing_marking')).not.toBeInTheDocument(),
    );
    expect(queries).toContain('severity=error');
    await userEvent.selectOptions(screen.getByLabelText(imports.filters.code), 'gap');
    await waitFor(() => expect(queries).toContain('severity=error&code=gap'));

    const report = await screen.findByRole('heading', { name: 'Raport import' });
    expect(report.tagName).toBe('H3');
    expect(screen.getByText('812', { selector: 'strong' })).toBeInTheDocument();
    const article = report.closest('article');
    expect(article).not.toBeNull();
    expect(
      within(article as HTMLElement).getByRole('columnheader', { name: 'Cod' }),
    ).toBeInTheDocument();
    expect(
      within(article as HTMLElement).getByRole('link', { name: 'Relația 123' }),
    ).toHaveAttribute('href', 'https://www.openstreetmap.org/relation/123');
    expect(container.querySelector('script')).toBeNull();
  });

  it('spune când raportul lipsește', async () => {
    detailHandlers(() =>
      HttpResponse.json(
        { error: { code: 'report_not_found', message: 'x', details: {} } },
        { status: 404 },
      ),
    );
    mount(<ImportDetail id="run-ok" />);
    expect(await screen.findByText(imports.report.missing)).toBeInTheDocument();
  });

  it('arată eroarea când raportul nu se poate încărca', async () => {
    detailHandlers(() =>
      HttpResponse.json(
        { error: { code: 'provider_not_configured', message: 'x', details: {} } },
        { status: 503 },
      ),
    );
    mount(<ImportDetail id="run-ok" />);
    expect(
      await screen.findByText(imports.report.loadFailed, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it('nu arată secțiunea celor care nu sunt administratori', () => {
    render(
      <NextIntlClientProvider
        locale="ro"
        timeZone="UTC"
        messages={{ common, admin, 'admin-imports': imports }}
      >
        <QueryClientProvider client={makeQueryClient()}>
          <AdminAccessContext.Provider value={{ userId: 'me', roles: ['editor'] }}>
            <ImportsPage />
          </AdminAccessContext.Provider>
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(admin.access.forbiddenTitle)).toBeInTheDocument();
    expect(screen.queryByText(imports.title)).not.toBeInTheDocument();
  });
});

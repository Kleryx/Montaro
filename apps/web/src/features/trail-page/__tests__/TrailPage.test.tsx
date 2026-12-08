import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { type TrailDetail } from '../api';
import type { TrailLoad } from '../load';
import { TrailPage } from '../TrailPage';
import { FULL, GENERATED_STAGE, MINIMAL, PARENT, WITH_GAPS } from './fixtures';

vi.mock('../TrailMap', () => ({ TrailMap: () => <div data-testid="trail-map" /> }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => '/trails/test',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

function renderPage(slug: string, initial: TrailLoad, locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <TrailPage slug={slug} initial={initial} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const ok = (trail: TrailDetail): TrailLoad => ({ kind: 'ok', trail });

function stat(label: string): HTMLElement {
  const node = screen.getByText(label).parentElement;
  if (!node) throw new Error(`No stat ${label}`);
  return node;
}

/** Compares without whitespace: the unit sits in its own span, so "1.100" and "m" touch. */
function expectStat(label: string, value: string) {
  const text = (stat(label).textContent ?? '').replace(/\s/g, '');
  expect(text).toContain(value.replace(/\s/g, ''));
}

describe('TrailPage: câmpurile din contract', () => {
  it('afișează fixture-ul complet', () => {
    renderPage(FULL.slug, ok(FULL));
    expect(screen.getByRole('heading', { level: 1, name: FULL.name })).toBeInTheDocument();
    expect(screen.getByText('bandă roșie')).toBeInTheDocument();
    expect(screen.getByText(/Munții Exemplu/)).toBeInTheDocument();
    expectStat('Lungime', '9,8 km');
    expectStat('Urcare', '1.100 m');
    expectStat('Coborâre', '150 m');
    expectStat('Durată estimată', '4 h 0 min');
    expectStat('Efort', '3 din 4');
    expectStat('Dificultate tehnică', 'T2 · drumeție montană');
    expectStat('Altitudine minimă', '820 m');
    expectStat('Altitudine maximă', '1.960 m');
    expect(screen.getByText(/fără pauze, calculată după DIN 33466/)).toBeInTheDocument();
    expect(screen.getByText('Un traseu descris în OpenStreetMap.')).toBeInTheDocument();
    expect(screen.queryByText(/întreruper/)).not.toBeInTheDocument();
  });

  it('listează locurile după distanța de la start, cu link spre /places/[id]', () => {
    renderPage(FULL.slug, ok(FULL));
    const links = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.startsWith('/places/'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/places/p1', '/places/p2']);
    expect(links[0]).toHaveTextContent('Cabana Exemplu');
    expect(
      screen.getByText(/Cabană · 4,2 km de la start · Altitudine: 1.650 m/),
    ).toBeInTheDocument();
  });

  it('arată „necunoscut” pentru toate valorile null, nu 0', () => {
    renderPage(MINIMAL.slug, ok(MINIMAL));
    for (const label of [
      'Lungime',
      'Urcare',
      'Coborâre',
      'Durată estimată',
      'Efort',
      'Dificultate tehnică',
      'Altitudine minimă',
      'Altitudine maximă',
    ]) {
      expect(stat(label)).toHaveTextContent('necunoscut');
      expect(stat(label).textContent).not.toMatch(/\d/);
    }
    expect(screen.getByText('Sensul traseului nu a putut fi stabilit din date.')).toBeVisible();
    expect(screen.getByText(/Zone/).parentElement).toHaveTextContent('necunoscut');
  });

  it('notează golurile din OpenStreetMap', () => {
    renderPage(WITH_GAPS.slug, ok(WITH_GAPS));
    expect(
      screen.getByText('În OpenStreetMap, traseul are 2 întreruperi (340 m). Nu le completăm.'),
    ).toBeInTheDocument();
  });

  it('notează etapa generată și leagă spre traseul părinte', () => {
    renderPage(GENERATED_STAGE.slug, ok(GENERATED_STAGE));
    expect(screen.getByText('Etapă generată automat')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Drumul Mare/ })).toHaveAttribute(
      'href',
      '/trails/drumul-mare',
    );
  });

  it('listează etapele traseului părinte', () => {
    renderPage(PARENT.slug, ok(PARENT));
    const second = screen.getByRole('link', { name: /Etapa 2: A doua/ });
    expect(second).toHaveAttribute('href', '/trails/etapa-2');
    expect(second).toHaveTextContent('necunoscut');
    expect(screen.getByRole('link', { name: /Etapa 1: Prima · 21,0 km/ })).toBeInTheDocument();
  });

  it('taie descrierea la 600 de caractere și o arată întreagă la „Mai mult”', async () => {
    const long = { ...FULL, description: `${'a'.repeat(650)}SFÂRȘIT` };
    renderPage(long.slug, ok(long));
    expect(screen.queryByText(/SFÂRȘIT/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mai mult' }));
    expect(screen.getByText(/SFÂRȘIT/)).toBeInTheDocument();
  });

  it('arată mereu nota de siguranță și atribuirea, în română și engleză', () => {
    const { unmount } = renderPage(MINIMAL.slug, ok(MINIMAL));
    expect(
      screen.getByText(/Informațiile pot fi incomplete sau depășite\. Verifică vremea/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Niciun traseu nu este garantat sigur\./)).toBeInTheDocument();
    expect(screen.getByText('© OpenStreetMap contributors (ODbL)')).toBeInTheDocument();
    expect(screen.getByText(/Copernicus DEM GLO-30/)).toBeInTheDocument();
    const osm = screen.getByRole('link', { name: 'Vezi în OpenStreetMap' });
    expect(osm).toHaveAttribute('href', MINIMAL.source.osm_url);
    unmount();

    renderPage(FULL.slug, ok(FULL), 'en');
    expect(screen.getByText(/No trail is guaranteed safe\./)).toBeInTheDocument();
    expectStat('Length', '9.8 km');
    expect(screen.getByRole('link', { name: 'View on OpenStreetMap' })).toBeInTheDocument();
  });

  it('are linkurile de acțiune: planifică, GPX cu sens și tipărește', async () => {
    renderPage(FULL.slug, ok(FULL));
    expect(screen.getByRole('link', { name: 'Planifică de aici' })).toHaveAttribute(
      'href',
      `/plan?from_trail=${FULL.slug}`,
    );
    expect(screen.getByRole('link', { name: 'Tipărește' })).toHaveAttribute(
      'href',
      `/trails/${FULL.slug}/print`,
    );
    const gpx = screen.getByRole('link', { name: 'GPX' });
    expect(gpx).toHaveAttribute(
      'href',
      `${API_URL}/api/v1/trails/${FULL.slug}/gpx?direction=forward`,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Inversează sensul' }));
    expect(screen.getByRole('link', { name: 'GPX' })).toHaveAttribute(
      'href',
      `${API_URL}/api/v1/trails/${FULL.slug}/gpx?direction=reverse`,
    );
  });
});

describe('TrailPage: inversarea sensului', () => {
  it('schimbă urcarea cu coborârea și durata cu duration_reverse_s', async () => {
    renderPage(FULL.slug, ok(FULL));
    const button = screen.getByRole('button', { name: 'Inversează sensul' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expectStat('Urcare', '150 m');
    expectStat('Coborâre', '1.100 m');
    expectStat('Durată estimată', '2 h 30 min');
    await userEvent.click(button);
    expectStat('Urcare', '1.100 m');
    expectStat('Durată estimată', '4 h 0 min');
  });

  it('durata inversă lipsă rămâne „necunoscut”, nu durata de dus', async () => {
    const trail = { ...FULL, duration_reverse_s: null };
    renderPage(trail.slug, ok(trail));
    await userEvent.click(screen.getByRole('button', { name: 'Inversează sensul' }));
    expectStat('Durată estimată', 'necunoscut');
  });

  it('contextul expune direction, setDirection și highlightDistance', async () => {
    vi.resetModules();
    const { useTrailPage } = await import('../context');
    function Probe() {
      const { direction, setDirection, highlightDistance, highlightedDistance, trail } =
        useTrailPage();
      return (
        <div>
          <span data-testid="probe">{`${trail.slug}|${direction}|${String(highlightedDistance)}`}</span>
          <button onClick={() => setDirection('reverse')}>probe-reverse</button>
          <button onClick={() => highlightDistance(1200)}>probe-highlight</button>
        </div>
      );
    }
    vi.doMock('../TrailView', () => ({ TrailView: Probe }));
    const { TrailPage: Fresh } = await import('../TrailPage');
    render(
      <NextIntlClientProvider locale="ro" messages={loadMessages('ro')}>
        <QueryClientProvider client={makeQueryClient()}>
          <Fresh slug={FULL.slug} initial={ok(FULL)} />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(`${FULL.slug}|forward|null`);
    await userEvent.click(screen.getByText('probe-reverse'));
    await userEvent.click(screen.getByText('probe-highlight'));
    expect(screen.getByTestId('probe')).toHaveTextContent(`${FULL.slug}|reverse|1200`);
    vi.doUnmock('../TrailView');
  });
});

describe('TrailPage: erori', () => {
  it('410 de la server: mesajul de retragere, link spre OSM, fără statistici', () => {
    renderPage('vechi', {
      kind: 'retired',
      details: {
        retired_at: '2026-11-02T08:00:00Z',
        name: 'Traseu vechi',
        osm_url: 'https://www.openstreetmap.org/relation/9',
      },
    });
    expect(
      screen.getByText('Acest traseu a fost retras din OpenStreetMap la 2 noiembrie 2026.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vezi în OpenStreetMap' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/relation/9',
    );
    expect(screen.queryByText('Lungime')).not.toBeInTheDocument();
    expect(screen.getByText(/Niciun traseu nu este garantat sigur/)).toBeInTheDocument();
  });

  it('410 primit în browser (serverul n-a putut ajunge la API) arată același mesaj', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails/vechi`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'trail_retired',
              message: 'Retired.',
              details: {
                retired_at: '2026-11-02T08:00:00Z',
                name: 'Traseu vechi',
                osm_url: 'https://www.openstreetmap.org/relation/9',
              },
            },
          },
          { status: 410 },
        ),
      ),
    );
    renderPage('vechi', { kind: 'unavailable' });
    expect(
      await screen.findByText(/a fost retras din OpenStreetMap la 2 noiembrie 2026/),
    ).toBeVisible();
    expect(screen.queryByText('Lungime')).not.toBeInTheDocument();
  });

  it('404 afișează pagina „nu există”', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails/lipsa`, () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'Not found.', details: {} } },
          { status: 404 },
        ),
      ),
    );
    renderPage('lipsa', { kind: 'unavailable' });
    expect(await screen.findByRole('heading', { name: 'Acest traseu nu există.' })).toBeVisible();
    expect(screen.queryByText('Lungime')).not.toBeInTheDocument();
  });

  it('o eroare a API-ului arată eroarea și reîncercarea, nu un traseu inventat', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails/x`, () =>
        HttpResponse.json(
          { error: { code: 'internal_error', message: 'Boom.', details: {} } },
          { status: 500 },
        ),
      ),
    );
    renderPage('x', { kind: 'unavailable' });
    expect(
      await screen.findByText('Traseul nu a putut fi încărcat.', {}, { timeout: 5000 }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument();
  });

  it('încarcă în browser când serverul n-a putut ajunge la API', async () => {
    server.use(http.get(`${API_URL}/api/v1/trails/${FULL.slug}`, () => HttpResponse.json(FULL)));
    renderPage(FULL.slug, { kind: 'unavailable' });
    expect(await screen.findByRole('heading', { level: 1, name: FULL.name })).toBeVisible();
  });
});

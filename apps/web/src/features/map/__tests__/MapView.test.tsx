import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { MapView } from '../MapView';
import { formatMapHash, parseMapHash } from '../url';
import { hasWebGL } from '../webgl';
import { FakeMap } from './fakeMaplibre';
import { CONFIG, CONFIG_URL, configHandler, renderMap } from './helpers';

vi.mock('maplibre-gl', async () => {
  const { FakeMap: Map } = await import('./fakeMaplibre');
  return { Map, default: { Map } };
});
vi.mock('../webgl', () => ({ hasWebGL: vi.fn(() => true) }));

async function loadedMap(): Promise<FakeMap> {
  await waitFor(() => expect(FakeMap.instances.length).toBeGreaterThan(0));
  const map = FakeMap.last;
  act(() => map.fire('style.load'));
  return map;
}

beforeEach(() => {
  FakeMap.instances = [];
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.mocked(hasWebGL).mockReturnValue(true);
  Reflect.deleteProperty(navigator, 'geolocation');
});

function stubGeolocation(getCurrentPosition: Geolocation['getCurrentPosition']): void {
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
}

describe('MapView', () => {
  it('se încarcă cu configurația simulată și afișează toate controalele', async () => {
    server.use(configHandler());
    renderMap(<MapView />);

    expect(await screen.findByRole('status')).toHaveTextContent('Se încarcă harta…');
    const map = await loadedMap();

    const region = screen.getByRole('region', { name: 'Hartă' });
    expect(region).toHaveAttribute('tabindex', '0');
    for (const name of [
      'Mărește',
      'Micșorează',
      'Arată locația mea',
      'Orientează harta spre nord',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByTestId('map-scale')).toHaveTextContent(/\d+ (m|km)/);
    expect(screen.getByText('© OpenStreetMap contributors')).toBeInTheDocument();
    expect(screen.getByText('© OpenMapTiles')).toBeInTheDocument();

    // Max bounds and style come from the configuration; tile URLs carry the data version.
    expect(map.options.maxBounds).toEqual([
      [19.5, 43.3],
      [30.5, 48.6],
    ]);
    expect(map.options.bounds).toEqual([19.5, 43.3, 30.5, 48.6]);
    const style = map.options.style as unknown as {
      name: string;
      sources: Record<string, { url: string; attribution?: string }>;
    };
    expect(style.name).toBe('Montaro Outdoor (light, ro)');
    expect(style.sources.trails?.url).toBe('https://tiles.test/trails?v=2026-12-01T00%3A00%3A00Z');
  });

  it('atribuirea compactă se extinde la apăsare', async () => {
    server.use(configHandler());
    const user = userEvent.setup();
    renderMap(<MapView />);
    await loadedMap();

    const toggle = screen.getByRole('button', { name: 'Arată atribuirea hărții' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Ascunde atribuirea hărții' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('eroarea de configurație afișează mesajul și butonul de reîncercare', async () => {
    let calls = 0;
    server.use(
      http.get(CONFIG_URL, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'provider_unavailable', message: 'Down.', details: {} } },
              { status: 503 },
            )
          : HttpResponse.json(CONFIG);
      }),
    );
    const user = userEvent.setup();
    renderMap(<MapView />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Harta nu s-a putut încărca');
    await user.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    await loadedMap();
    expect(screen.queryByText('Harta nu s-a putut încărca')).not.toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('un stil care nu se încarcă arată eroarea, iar reîncercarea creează harta din nou', async () => {
    server.use(configHandler());
    const user = userEvent.setup();
    renderMap(<MapView />);
    await waitFor(() => expect(FakeMap.instances).toHaveLength(1));
    act(() => FakeMap.last.fire('error', { error: new Error('style 404') }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Harta nu s-a putut încărca');
    await user.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    await waitFor(() => expect(FakeMap.instances).toHaveLength(2));
    expect(FakeMap.instances[0]?.removed).toBe(true);
  });

  it('fără WebGL arată mesajul dedicat', async () => {
    vi.mocked(hasWebGL).mockReturnValue(false);
    server.use(configHandler());
    renderMap(<MapView />);
    expect(
      await screen.findByText('Browserul tău nu poate afișa harta interactivă'),
    ).toBeInTheDocument();
    expect(FakeMap.instances).toHaveLength(0);
  });

  it('fără internet arată bannerul offline în locul erorii', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    server.use(http.get(CONFIG_URL, () => HttpResponse.error()));
    renderMap(<MapView />);
    expect(
      await screen.findByText(
        'Nu ai conexiune la internet. Unele informații pot fi neactualizate.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Harta nu s-a putut încărca')).not.toBeInTheDocument();
    online.mockRestore();
  });

  it('fragmentul #map= poziționează harta la încărcare și se actualizează la mișcare', async () => {
    window.history.replaceState(null, '', '/#map=12/45.40000/25.45000');
    server.use(configHandler());
    renderMap(<MapView syncUrl />);
    const map = await loadedMap();

    expect(map.options.center).toEqual([25.45, 45.4]);
    expect(map.options.zoom).toBe(12);
    expect(map.options.bounds).toBeUndefined();

    map.zoom = 13.456;
    map.center = { lng: 25.123456789, lat: 45.987654321 };
    act(() => map.fire('moveend'));
    expect(window.location.hash).toBe('#map=13.46/45.98765/25.12346');
  });

  it('fără syncUrl nu scrie în URL', async () => {
    server.use(configHandler());
    renderMap(<MapView />);
    const map = await loadedMap();
    expect(map.listenerCount('moveend')).toBe(0);
    expect(window.location.hash).toBe('');
  });

  it('tastatura: săgețile mută harta, +/− schimbă zoom-ul', async () => {
    server.use(configHandler());
    const user = userEvent.setup();
    renderMap(<MapView />);
    const map = await loadedMap();

    screen.getByRole('region', { name: 'Hartă' }).focus();
    await user.keyboard('{ArrowRight}+-');
    expect(map.calls).toEqual([
      ['panBy', [100, 0], { animate: true }],
      ['zoomIn', { animate: true }],
      ['zoomOut', { animate: true }],
    ]);
  });

  it('cu prefers-reduced-motion mișcările camerei sunt instantanee', async () => {
    const matchMedia = vi.fn((query: string) => ({
      matches: query.includes('reduced-motion'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMedia);
    server.use(configHandler());
    const user = userEvent.setup();
    renderMap(<MapView />);
    const map = await loadedMap();

    await user.click(screen.getByRole('button', { name: 'Mărește' }));
    await user.click(screen.getByRole('button', { name: 'Orientează harta spre nord' }));
    expect(map.calls).toEqual([
      ['zoomIn', { animate: false }],
      ['resetNorthPitch', { animate: false }],
    ]);
    vi.unstubAllGlobals();
  });

  it('localizarea cere permisiunea doar la apăsare; refuzul arată mesajul', async () => {
    const getCurrentPosition = vi.fn(
      (_success: PositionCallback, error?: PositionErrorCallback | null) =>
        error?.({ code: 1, message: 'denied' } as GeolocationPositionError),
    );
    stubGeolocation(getCurrentPosition);
    server.use(configHandler());
    const user = userEvent.setup();
    renderMap(<MapView />);
    await loadedMap();

    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Arată locația mea' }));
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Nu avem acces la locația ta');
  });

  it('localizarea reușită centrează harta pe poziție', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) =>
      success({ coords: { longitude: 25.5, latitude: 45.5 } } as GeolocationPosition),
    );
    stubGeolocation(getCurrentPosition);
    server.use(configHandler());
    const user = userEvent.setup();
    renderMap(<MapView />);
    const map = await loadedMap();

    await user.click(screen.getByRole('button', { name: 'Arată locația mea' }));
    expect(map.calls).toEqual([['easeTo', { center: [25.5, 45.5], zoom: 14, animate: true }]]);
  });
});

describe('fragmentul #map=', () => {
  it('citește și scrie zoom/lat/lon cu 5 zecimale, păstrând alți parametri', () => {
    expect(parseMapHash('#map=9.5/45.12345/25.54321')).toEqual({
      zoom: 9.5,
      center: [25.54321, 45.12345],
    });
    expect(parseMapHash('#map=abc')).toBeNull();
    expect(parseMapHash('#map=9/95/25')).toBeNull();
    expect(parseMapHash('')).toBeNull();
    expect(formatMapHash('#layer=slope', { zoom: 10, center: [25.1, 45.2] })).toBe(
      '#layer=slope&map=10/45.20000/25.10000',
    );
  });
});

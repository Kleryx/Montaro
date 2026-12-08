import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import explore from '../../../../../../packages/i18n/locales/ro/explore.json';
import exploreFilters from '../../../../../../packages/i18n/locales/ro/explore-filters.json';
import map from '../../../../../../packages/i18n/locales/ro/map.json';
import mapTerrain from '../../../../../../packages/i18n/locales/ro/map-terrain.json';
import search from '../../../../../../packages/i18n/locales/ro/search.json';
import trailCompare from '../../../../../../packages/i18n/locales/ro/trail-compare.json';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { CONFIG, configHandler } from '../../map/__tests__/helpers';
import { ExplorePage } from '../ExplorePage';
import { ExploreFakeMap } from './fakeMap';

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('Expected a value.');
  return value;
}

let current = new URLSearchParams();
const replace = vi.fn();
const push = vi.fn();

vi.mock('next/navigation', () => ({ useSearchParams: () => current }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace, push }),
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('maplibre-gl', async () => {
  const { ExploreFakeMap: Map } = await import('./fakeMap');
  return { Map, default: { Map } };
});
vi.mock('../../map/webgl', () => ({ hasWebGL: () => true }));

const TRAILS_URL = `${API_URL}/api/v1/trails`;

function trail(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `t-${index}`,
    slug: `traseu-${index}`,
    name: `Traseu ${index}`,
    from_name: null,
    to_name: null,
    ref: null,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red', raw: null },
    length_m: 9800,
    ascent_m: 640,
    descent_m: 640,
    duration_s: 16_200,
    effort: 2,
    sac_scale_max: 'T2',
    is_loop: false,
    start: { type: 'Point', coordinates: [25.4 + index / 1000, 45.4] },
    bbox: [25.4, 45.4, 25.5, 45.5],
    areas: [{ id: 'a-1', kind: 'massif', name: 'Munții Bucegi' }],
    status: 'active',
    ...overrides,
  };
}

function page(items: unknown[], next: string | null = null, total = items.length) {
  return { items, next_cursor: next, total_estimate: total };
}

function respondWith(body: unknown, requests: URL[] = []) {
  server.use(
    http.get(TRAILS_URL, ({ request }) => {
      requests.push(new URL(request.url));
      return HttpResponse.json(body as object);
    }),
  );
  return requests;
}

function mount(config: Record<string, unknown> = CONFIG) {
  server.use(configHandler(config));
  return render(
    <NextIntlClientProvider
      locale="ro"
      messages={{
        common,
        map,
        'map-terrain': mapTerrain,
        explore,
        'explore-filters': exploreFilters,
        search,
        'trail-compare': trailCompare,
      }}
    >
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ExplorePage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function loadedMap(): Promise<ExploreFakeMap> {
  await waitFor(() => expect(ExploreFakeMap.instances.length).toBeGreaterThan(0));
  const instance = ExploreFakeMap.last;
  act(() => instance.fire('style.load'));
  return instance;
}

class FakeObserver {
  static instances: FakeObserver[] = [];
  constructor(readonly callback: (entries: { isIntersecting: boolean }[]) => void) {
    FakeObserver.instances.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    FakeObserver.instances = FakeObserver.instances.filter((item) => item !== this);
  }
  static reachEnd() {
    act(() => {
      for (const observer of FakeObserver.instances) observer.callback([{ isIntersecting: true }]);
    });
  }
}

beforeEach(() => {
  ExploreFakeMap.instances = [];
  FakeObserver.instances = [];
  replace.mockClear();
  push.mockClear();
  current = new URLSearchParams();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

describe('ExplorePage: lista', () => {
  it('trimite filtrele, bbox și limita din URL către API și ignoră valorile invalide', async () => {
    current = new URLSearchParams(
      'length_max=10000&effort=3&effort=2&sort=length_asc&ascent_max=abc&bbox=25,45,25.5,45.4&q=nu',
    );
    const requests = respondWith(page([trail(1)]));
    mount();

    await screen.findByText('Traseu 1');
    const query = must(requests[0]).searchParams;
    expect(query.get('length_max')).toBe('10000');
    expect(query.getAll('effort')).toEqual(['2', '3']);
    expect(query.get('sort')).toBe('length_asc');
    expect(query.get('bbox')).toBe('25,45,25.5,45.4');
    expect(query.get('limit')).toBe('20');
    expect(query.has('ascent_max')).toBe(false);
    expect(query.has('q')).toBe(false);
  });

  it('arată cardul cu marcaj, lungime, urcare, durată, efort și zonă', async () => {
    respondWith(page([trail(1)]));
    mount();

    const card = must((await screen.findByText('Traseu 1')).closest('article'));
    expect(within(card).getByRole('link', { name: 'Traseu 1' })).toHaveAttribute(
      'href',
      '/trails/traseu-1',
    );
    expect(within(card).getByText('bandă roșie')).toBeInTheDocument();
    expect(within(card).getByText('9,8 km')).toBeInTheDocument();
    expect(within(card).getByText('640 m')).toBeInTheDocument();
    expect(within(card).getByText('4 h 30 min')).toBeInTheDocument();
    expect(within(card).getByText('mediu')).toBeInTheDocument();
    expect(within(card).getByText('Munții Bucegi')).toBeInTheDocument();
  });

  it('arată „necunoscut” pentru valorile lipsă, nu 0', async () => {
    respondWith(
      page([
        trail(1, {
          length_m: null,
          ascent_m: null,
          duration_s: null,
          effort: null,
          marking: null,
          areas: [],
        }),
      ]),
    );
    mount();

    const card = must((await screen.findByText('Traseu 1')).closest('article'));
    expect(card.querySelectorAll('[data-unknown="true"]')).toHaveLength(5);
    expect(within(card).queryByText(/^0/)).not.toBeInTheDocument();
  });

  it('încarcă pagina următoare când sfârșitul listei ajunge în ecran', async () => {
    const requests: URL[] = [];
    server.use(
      http.get(TRAILS_URL, ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        return HttpResponse.json(
          url.searchParams.get('cursor') === 'c2'
            ? page([trail(21)], null, 21)
            : page(
                Array.from({ length: 20 }, (_, i) => trail(i + 1)),
                'c2',
                21,
              ),
        );
      }),
    );
    mount();

    await screen.findByText('Traseu 20');
    expect(screen.queryByText('Traseu 21')).not.toBeInTheDocument();
    FakeObserver.reachEnd();
    await screen.findByText('Traseu 21');
    expect(requests.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'c2']);
  });

  it('randează doar o parte din carduri când lista are peste 50 de trasee', async () => {
    respondWith(
      page(
        Array.from({ length: 120 }, (_, i) => trail(i + 1)),
        null,
        120,
      ),
    );
    mount();

    await screen.findByText('Traseu 1');
    const rendered = screen.getAllByRole('article').length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(40);
    expect(screen.getByRole('list', { name: 'Lista de trasee' })).toBeInTheDocument();
    expect(screen.getByText('120 de trasee')).toBeInTheDocument();
  });

  it('lista goală arată mesajul și „Resetează filtrele” scoate filtrele din URL', async () => {
    current = new URLSearchParams('length_max=1000&bbox=25,45,25.5,45.4');
    respondWith(page([]));
    mount();

    expect(await screen.findByText('Niciun traseu nu corespunde filtrelor')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Resetează filtrele' }));
    expect(replace).toHaveBeenCalledTimes(1);
    const url = new URL(must(replace.mock.calls[0])[0] as string, 'http://x');
    expect(url.searchParams.has('length_max')).toBe(false);
    expect(url.searchParams.get('bbox')).toBe('25,45,25.5,45.4');
  });

  it('eroarea arată mesajul și „Reîncearcă” repetă cererea', async () => {
    let calls = 0;
    server.use(
      http.get(TRAILS_URL, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'internal_error', message: 'x', details: {} } },
              { status: 500 },
            )
          : HttpResponse.json(page([trail(1)]));
      }),
    );
    mount();

    expect(await screen.findByText('Traseele nu s-au putut încărca')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    expect(await screen.findByText('Traseu 1')).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('fără internet lista rămâne din cache, fără eroare', async () => {
    respondWith(page([trail(1)]));
    mount();
    await screen.findByText('Traseu 1');

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    // The page keeps the cached list, with no error; the layout shows the offline banner.
    expect(screen.queryByText('Traseele nu s-au putut încărca')).not.toBeInTheDocument();
    expect(screen.getByText('Traseu 1')).toBeInTheDocument();
  });
});

describe('ExplorePage: harta', () => {
  it('„Caută în această zonă” apare doar după mutarea hărții și setează bbox', async () => {
    respondWith(page([trail(1)]));
    mount();
    const instance = await loadedMap();
    await screen.findByText('Traseu 1');

    expect(screen.queryByRole('button', { name: 'Caută în această zonă' })).not.toBeInTheDocument();
    // A move without a pointer (keys, zoom buttons) counts too.
    act(() => instance.fire('moveend', {}));
    const button = await screen.findByRole('button', { name: 'Caută în această zonă' });
    await userEvent.click(button);

    expect(replace).toHaveBeenCalledTimes(1);
    const url = new URL(must(replace.mock.calls[0])[0] as string, 'http://x');
    expect(url.searchParams.get('bbox')).toBe('25,45,25.5,45.4');
    expect(screen.queryByRole('button', { name: 'Caută în această zonă' })).not.toBeInTheDocument();
  });

  it('butonul 3D e pe hartă și pornește relieful cu înclinare de 60°', async () => {
    window.localStorage.clear();
    respondWith(page([trail(1)]));
    mount({ ...CONFIG, sources: { ...CONFIG.sources, terrain: 'https://tiles.test/terrain' } });
    const instance = await loadedMap();
    const setTerrain = vi.fn();
    Object.assign(instance, { setTerrain });

    const button = await screen.findByRole('button', { name: 'Relief 3D' });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);

    expect(setTerrain).toHaveBeenLastCalledWith({ source: 'terrain', exaggeration: 1.3 });
    expect(instance.calls).toContainEqual(['easeTo', { pitch: 60, animate: true }]);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    window.localStorage.clear();
  });

  it('evidențierea urmează cardul cu mouse-ul sau cu focusul', async () => {
    respondWith(page([trail(1), trail(2)]));
    mount();
    const instance = await loadedMap();
    await screen.findByText('Traseu 2');

    expect(instance.layerFilters.get('explore-highlight-line')).toEqual([
      '==',
      ['get', 'trail_id'],
      '',
    ]);

    const second = must(screen.getByText('Traseu 2').closest('li'));
    await userEvent.hover(second);
    await waitFor(() =>
      expect(instance.layerFilters.get('explore-highlight-line')).toEqual([
        '==',
        ['get', 'trail_id'],
        't-2',
      ]),
    );
    await userEvent.unhover(second);
    await waitFor(() =>
      expect(instance.layerFilters.get('explore-highlight-line')).toEqual([
        '==',
        ['get', 'trail_id'],
        '',
      ]),
    );

    await userEvent.tab();
    act(() => screen.getByRole('link', { name: 'Traseu 1' }).focus());
    await waitFor(() =>
      expect(instance.layerFilters.get('explore-highlight-line')).toEqual([
        '==',
        ['get', 'trail_id'],
        't-1',
      ]),
    );
  });

  it('clic pe un punct de start deschide fișa scurtă cu link spre traseu', async () => {
    respondWith(page([trail(1)]));
    mount();
    const instance = await loadedMap();
    await screen.findByText('Traseu 1');

    act(() =>
      instance.fire(
        'click',
        { features: [{ properties: { trail_id: 't-1', slug: 'traseu-1' } }] },
        'explore-start-points',
      ),
    );
    const summary = await screen.findByRole('region', { name: 'Fișa traseului' });
    expect(within(summary).getByRole('link', { name: 'Deschide traseul' })).toHaveAttribute(
      'href',
      '/trails/traseu-1',
    );
    await userEvent.click(within(summary).getByRole('button', { name: 'Închide fișa' }));
    expect(screen.queryByRole('region', { name: 'Fișa traseului' })).not.toBeInTheDocument();
  });

  it('clic pe un cluster mărește zoom-ul la nivelul la care se desface', async () => {
    respondWith(page([trail(1)]));
    mount();
    const instance = await loadedMap();
    await screen.findByText('Traseu 1');
    const getClusterExpansionZoom = vi.fn().mockResolvedValue(11);
    instance.sources.set('explore-starts', { getClusterExpansionZoom, setData: vi.fn() });

    act(() =>
      instance.fire(
        'click',
        {
          features: [
            {
              properties: { cluster_id: 7 },
              geometry: { type: 'Point', coordinates: [25.4, 45.4] },
            },
          ],
        },
        'explore-clusters',
      ),
    );
    await waitFor(() =>
      expect(instance.calls.find(([name]) => name === 'easeTo')?.[1]).toMatchObject({
        center: [25.4, 45.4],
        zoom: 11,
      }),
    );
    expect(getClusterExpansionZoom).toHaveBeenCalledWith(7);
  });

  it('area_id din URL încadrează harta pe traseele zonei', async () => {
    current = new URLSearchParams('area_id=3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f');
    const requests = respondWith(page([trail(1, { bbox: [25.2, 45.1, 25.6, 45.5] })]));
    mount();
    const instance = await loadedMap();
    await screen.findByText('Traseu 1');

    expect(must(requests[0]).searchParams.get('area_id')).toBe(
      '3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f',
    );
    await waitFor(() => expect(instance.fitted).toHaveLength(1));
    // The move made by the page itself does not offer "search this area".
    act(() => instance.fire('moveend', {}));
    expect(screen.queryByRole('button', { name: 'Caută în această zonă' })).not.toBeInTheDocument();
    expect((instance.fitted[0] as unknown[])[0]).toEqual([
      [25.2, 45.1],
      [25.6, 45.5],
    ]);
  });
});

describe('ExplorePage: ecran mic', () => {
  it('sub 768 px lista stă într-un Sheet, nu în panoul din stânga', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    respondWith(page([trail(1)]));
    mount();

    const sheet = await screen.findByRole('dialog', { name: 'Trasee din această zonă' });
    expect(await within(sheet).findByText('Traseu 1')).toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Închide lista' }));
    expect(
      await screen.findByRole('button', { name: 'Arată lista de trasee' }),
    ).toBeInTheDocument();
  });
});

describe('ExplorePage: sticla clară', () => {
  it('lista e o foaie de sticlă cu carduri-plăcuță, iar căutarea și filtrele plutesc pe hartă', async () => {
    respondWith(page([trail(1)]));
    mount();

    const sheet = await screen.findByRole('dialog', { name: 'Trasee din această zonă' });
    expect(sheet).toHaveAttribute('data-glass-variant', 'sheet');
    const card = (await within(sheet).findByText('Traseu 1')).closest('article');
    expect(card).toHaveClass('mt-glass-tile');
    expect(card).not.toHaveClass('bg-surface');
    const search = screen.getByRole('search');
    expect(within(search).getByRole('combobox').parentElement).toHaveClass('mt-glass');
    expect(within(search).getByRole('button', { name: /^Filtre/ })).toHaveClass('mt-glass');
  });

  it('filtrele rapide de efort pun și scot efortul din URL', async () => {
    respondWith(page([trail(1)]));
    mount();

    const quick = await screen.findByRole('group', { name: 'Filtre rapide după efort' });
    const medium = within(quick).getByRole('button', { name: 'Mediu' });
    expect(medium).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(medium);
    expect(replace).toHaveBeenLastCalledWith('/?effort=2', { scroll: false });
  });

  it('un efort deja ales în URL apare apăsat și se poate scoate', async () => {
    current = new URLSearchParams('effort=2&effort=4');
    respondWith(page([trail(1)]));
    mount();

    const quick = await screen.findByRole('group', { name: 'Filtre rapide după efort' });
    const medium = within(quick).getByRole('button', { name: 'Mediu' });
    expect(medium).toHaveAttribute('aria-pressed', 'true');
    expect(within(quick).getByRole('button', { name: 'Ușor' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(medium);
    expect(replace).toHaveBeenLastCalledWith('/?effort=4', { scroll: false });
  });
});

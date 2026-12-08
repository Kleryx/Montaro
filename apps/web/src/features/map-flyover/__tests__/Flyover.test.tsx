import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import map from '../../../../../../packages/i18n/locales/ro/map.json';
import flyoverRo from '../../../../../../packages/i18n/locales/ro/map-flyover.json';
import { CONFIG, configHandler } from '../../map/__tests__/helpers';
import { FULL } from '../../trail-page/__tests__/fixtures';
import type { TrailDetail } from '../../trail-page/api';
import {
  bearingBetween,
  buildFlyoverPath,
  cameraAt,
  flyoverDurationMs,
  smoothBearings,
} from '../flyover';
import { FlyoverButton } from '../FlyoverButton';
import { server } from '@/test/server';

// The 3D map inside the dialog: a context with a fake MapLibre map instead of WebGL.
const fake = vi.hoisted(() => ({
  map: {
    getSource: (() => undefined) as (id: string) => unknown,
    setTerrain: (() => undefined) as (options: unknown) => undefined,
    jumpTo: (() => undefined) as (camera: unknown) => undefined,
  },
}));

vi.mock('@/features/map', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/map')>();
  const { MapContext } = await import('@/features/map/MapContext');
  return {
    ...actual,
    useMapLayer: () => undefined,
    MapView: ({ children }: { children?: ReactNode }) => (
      <MapContext.Provider
        value={{ map: fake.map as never, styleVersion: 1, reducedMotion: false }}
      >
        <div role="region" aria-label="Hartă">
          {children}
        </div>
      </MapContext.Provider>
    ),
  };
});

const WITH_TERRAIN = {
  ...CONFIG,
  sources: { ...CONFIG.sources, terrain: 'https://tiles.test/terrain' },
};

/** A straight line north along a meridian: 1° of latitude ≈ 111.2 km. */
function lineNorth(km: number): [number, number][] {
  return [
    [25, 45],
    [25, 45 + km / 111.195],
  ];
}

function trailOf(parts: [number, number][][]): TrailDetail {
  return { ...FULL, geometry: { type: 'MultiLineString', coordinates: parts } };
}

// requestAnimationFrame driven by hand: `frame(ms)` runs the queued callbacks at time `ms`.
let queue: Array<(time: number) => void> = [];
function frame(time: number) {
  const callbacks = queue;
  queue = [];
  act(() => {
    for (const callback of callbacks) callback(time);
  });
}

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderButton(trail: TrailDetail = trailOf([lineNorth(9.8)])) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NextIntlClientProvider locale="ro" messages={{ common, map, 'map-flyover': flyoverRo }}>
      <QueryClientProvider client={client}>
        <FlyoverButton trail={trail} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('durata animației', () => {
  it('20 s la fiecare 10 km, între 15 s și 90 s', () => {
    expect(flyoverDurationMs(10_000)).toBe(20_000);
    expect(flyoverDurationMs(25_000)).toBe(50_000);
    expect(flyoverDurationMs(9_800)).toBe(19_600);
    expect(flyoverDurationMs(7_500)).toBe(15_000);
    expect(flyoverDurationMs(2_000)).toBe(15_000);
    expect(flyoverDurationMs(0)).toBe(15_000);
    expect(flyoverDurationMs(45_000)).toBe(90_000);
    expect(flyoverDurationMs(120_000)).toBe(90_000);
  });
});

describe('drumul camerei', () => {
  it('eșantionează la 50 m și sare golurile', () => {
    const path = buildFlyoverPath([
      lineNorth(1),
      [
        [26, 45],
        [26, 45 + 0.5 / 111.195],
      ],
    ]);
    expect(path.length).toBeCloseTo(1500, 0);
    const first = path.frames.filter((item) => item.part === 0);
    const second = path.frames.filter((item) => item.part === 1);
    expect(first).toHaveLength(21);
    expect(second).toHaveLength(11);
    expect(first[1]?.distance).toBeCloseTo(50, 6);
    // The gap is not counted: the second part starts where the first ends.
    expect(second[0]?.distance).toBeCloseTo(first.at(-1)?.distance ?? Number.NaN, 6);
    // Just before the gap the camera is on the first part, at the gap it jumps to the second.
    expect(cameraAt(path, 999)?.center[0]).toBe(25);
    expect(cameraAt(path, 1001)?.center[0]).toBe(26);
  });

  it('camera are înclinare 65°, zoom 14 și orientarea traseului', () => {
    const camera = cameraAt(buildFlyoverPath([lineNorth(2)]), 500);
    expect(camera?.pitch).toBe(65);
    expect(camera?.zoom).toBe(14);
    expect(camera?.bearing).toBeCloseTo(0, 3);
    expect(bearingBetween([25, 45], [25.1, 45])).toBeCloseTo(90, 0);
  });

  it('netezește orientarea cu media mobilă pe 9 puncte, corect peste 0°', () => {
    expect(smoothBearings([350, 10, 350, 10, 0, 350, 10, 350, 10])[4]).toBeCloseTo(0, 6);
    const step = [0, 0, 0, 0, 0, 90, 90, 90, 90, 90];
    const smooth = smoothBearings(step);
    expect(smooth[0]).toBeCloseTo(0, 6);
    expect(smooth[4]).toBeGreaterThan(0);
    expect(smooth[4]).toBeLessThan(90);
    expect(smooth[9]).toBeCloseTo(90, 6);
  });
});

describe('FlyoverButton', () => {
  let jumpTo: ReturnType<typeof vi.fn<(camera: unknown) => undefined>>;
  let setTerrain: ReturnType<typeof vi.fn<(options: unknown) => undefined>>;

  beforeEach(() => {
    queue = [];
    setReducedMotion(false);
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => {
      queue.push(callback);
      return queue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      queue = [];
    });
    jumpTo = vi.fn<(camera: unknown) => undefined>();
    setTerrain = vi.fn<(options: unknown) => undefined>();
    fake.map.jumpTo = jumpTo;
    fake.map.setTerrain = setTerrain;
    fake.map.getSource = (id: string) => (id === 'terrain' ? {} : undefined);
    server.use(configHandler(WITH_TERRAIN));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function start() {
    const user = userEvent.setup();
    renderButton();
    const button = await screen.findByRole('button', { name: 'Previzualizare 3D' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await screen.findByRole('dialog');
    return user;
  }

  it('fără teren butonul e dezactivat, cu explicația', async () => {
    server.use(configHandler(CONFIG));
    renderButton();
    await screen.findByText('Relieful 3D nu e disponibil acum');
    const button = screen.getByRole('button', { name: 'Previzualizare 3D' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Relieful 3D nu e disponibil acum');
  });

  it('cu mișcare redusă butonul e dezactivat, cu explicația', async () => {
    setReducedMotion(true);
    renderButton();
    const button = screen.getByRole('button', { name: 'Previzualizare 3D' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      'Animația e dezactivată de setările de mișcare redusă',
    );
    // Even once the terrain is known to exist.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(button).toBeDisabled();
  });

  it('nu apare pentru un traseu fără geometrie', () => {
    const { container } = renderButton({ ...FULL, geometry: null });
    expect(container).toBeEmptyDOMElement();
  });

  it('pornește animația cu terenul și actualizează progresul textual', async () => {
    await start();
    expect(setTerrain).toHaveBeenCalledWith({ source: 'terrain', exaggeration: 1.3 });
    const live = screen.getByText('km 0,0 din 9,8');
    expect(live).toHaveAttribute('aria-live', 'polite');

    // 9,8 km → 19,6 s; after half of it the camera is at 4,9 km.
    frame(1000);
    frame(1000 + 9800);
    expect(live).toHaveTextContent('km 4,9 din 9,8');
    expect(jumpTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ pitch: 65, zoom: 14, bearing: expect.any(Number) }),
    );

    frame(1000 + 20_000);
    expect(live).toHaveTextContent('km 9,8 din 9,8');
    expect(screen.getByText('Previzualizarea s-a încheiat.')).toBeInTheDocument();
    expect(queue).toHaveLength(0);
  });

  it('Pauză/Reluare păstrează poziția, Oprește oprește', async () => {
    const user = await start();
    frame(0);
    frame(4900);
    const live = screen.getByText('km 2,4 din 9,8');

    await user.click(screen.getByRole('button', { name: 'Pauză' }));
    expect(queue).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Reluare' }));
    // The paused time does not count.
    frame(60_000);
    frame(60_000 + 4900);
    expect(live).toHaveTextContent('km 4,9 din 9,8');

    await user.click(screen.getByRole('button', { name: 'Oprește' }));
    expect(queue).toHaveLength(0);
    expect(screen.getByText('Animația s-a oprit.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pauză' })).not.toBeInTheDocument();
  });

  it.each([
    ['tragere', (target: Element) => fireEvent.pointerDown(target)],
    ['derulare', (target: Element) => fireEvent.wheel(target)],
    ['tastă', (target: Element) => fireEvent.keyDown(target, { key: 'ArrowUp' })],
  ])('o interacțiune cu harta (%s) oprește animația', async (_name, interact) => {
    await start();
    frame(0);
    frame(1000);
    const calls = jumpTo.mock.calls.length;

    interact(screen.getByRole('region', { name: 'Hartă' }));
    expect(screen.getByText('Animația s-a oprit.')).toBeInTheDocument();
    expect(queue).toHaveLength(0);
    frame(5000);
    expect(jumpTo).toHaveBeenCalledTimes(calls);
  });

  it('fără sursa terrain în stil arată că relieful nu e disponibil', async () => {
    fake.map.getSource = () => undefined;
    await start();
    expect(await screen.findByText('Relieful 3D nu e disponibil acum')).toBeInTheDocument();
    expect(setTerrain).not.toHaveBeenCalled();
    expect(queue).toHaveLength(0);
  });
});

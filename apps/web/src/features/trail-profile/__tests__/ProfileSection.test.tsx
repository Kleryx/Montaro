import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { HttpResponse, http } from 'msw';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { type Direction, TrailPageContext } from '@/features/trail-page/context';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { ProfileMapHover, ProfileSection } from '../ProfileSection';

vi.mock('@/features/flag-content/FlagButton', () => ({ FlagButton: () => null }));

type HoverHandler = (event: { lngLat: { lng: number; lat: number } } | null) => void;
const hover = vi.hoisted(() => ({ handler: null as HoverHandler | null, layers: [] as string[] }));
vi.mock('@/features/map', () => ({
  useMapHover: (layers: readonly string[], handler: HoverHandler) => {
    hover.layers = [...layers];
    hover.handler = handler;
  },
}));

const PROFILE = {
  direction: 'forward',
  sample_interval_m: 500,
  distances_m: [0, 500, 1000, 1500],
  elevations_m: [1000, 1100, null, 1300],
  parts: [
    { start_index: 0, end_index: 1 },
    { start_index: 2, end_index: 3 },
  ],
  ascent_m: 300,
  descent_m: 0,
  steepest: [{ start_m: 0, end_m: 200, grade_pct: 20 }],
};
const REVERSE = {
  ...PROFILE,
  direction: 'reverse',
  elevations_m: [1300, null, 1100, 1000],
};

const trail = { ...FULL, slug: 'poiana-cabana-exemplu' };

function Harness({ highlight }: { highlight: (m: number | null) => void }) {
  const [direction, setDirection] = useState<Direction>('forward');
  const [highlighted, setHighlighted] = useState<number | null>(null);
  return (
    <TrailPageContext.Provider
      value={{
        trail,
        direction,
        setDirection,
        highlightDistance: (m) => {
          highlight(m);
          setHighlighted(m);
        },
        highlightedDistance: highlighted,
      }}
    >
      <button onClick={() => setDirection('reverse')}>sens</button>
      <ProfileSection trail={trail} />
      <ProfileMapHover trail={trail} />
    </TrailPageContext.Provider>
  );
}

function renderSection(highlight: (m: number | null) => void = () => undefined) {
  return render(
    <NextIntlClientProvider locale="ro" messages={loadMessages('ro')}>
      <QueryClientProvider client={makeQueryClient()}>
        <Harness highlight={highlight} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const url = `${API_URL}/api/v1/trails/${trail.slug}/profile`;

describe('ProfileSection', () => {
  it('cere profilul forward și îl desenează', async () => {
    const seen: string[] = [];
    server.use(
      http.get(url, ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('direction') ?? '');
        return HttpResponse.json(PROFILE);
      }),
    );
    renderSection();
    expect(await screen.findByTestId('elevation-chart')).toBeInTheDocument();
    expect(seen).toEqual(['forward']);
    expect(screen.getByTestId('elevation-line').getAttribute('d')?.match(/M/g)).toHaveLength(2);
  });

  it('schimbarea sensului cere profilul reverse', async () => {
    const seen: string[] = [];
    server.use(
      http.get(url, ({ request }) => {
        const direction = new URL(request.url).searchParams.get('direction') ?? '';
        seen.push(direction);
        return HttpResponse.json(direction === 'reverse' ? REVERSE : PROFILE);
      }),
    );
    renderSection();
    await screen.findByTestId('elevation-chart');
    await userEvent.click(screen.getByRole('button', { name: 'sens' }));
    await waitFor(() => expect(seen).toEqual(['forward', 'reverse']));
  });

  it('mișcarea cursorului apelează highlightDistance cu distanța corectă', async () => {
    server.use(http.get(url, () => HttpResponse.json(PROFILE)));
    const highlight = vi.fn();
    renderSection(highlight);
    const chart = await screen.findByRole('slider');
    chart.focus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    // First press places the cursor at 0, the second moves it by 1% of 1500 m.
    expect(highlight.mock.calls).toEqual([[0], [15]]);
  });

  it('în sens invers marcatorul de pe hartă folosește distanța măsurată de la capătul celălalt', async () => {
    server.use(
      http.get(url, ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('direction') === 'reverse' ? REVERSE : PROFILE,
        ),
      ),
    );
    const highlight = vi.fn();
    renderSection(highlight);
    await screen.findByTestId('elevation-chart');
    await userEvent.click(screen.getByRole('button', { name: 'sens' }));
    await waitFor(() =>
      expect(screen.getByTestId('elevation-line').getAttribute('d')).toContain('M'),
    );
    const chart = await screen.findByRole('slider');
    chart.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(highlight).toHaveBeenLastCalledWith(1500);
  });

  it('trecerea pe linia traseului de pe hartă mută cursorul', async () => {
    server.use(http.get(url, () => HttpResponse.json(PROFILE)));
    const highlight = vi.fn();
    renderSection(highlight);
    await screen.findByTestId('elevation-chart');
    expect(hover.layers).toEqual(['trail-page-line-line']);
    // The end of the first part of the fixture geometry.
    act(() => hover.handler?.({ lngLat: { lng: 25.455, lat: 45.405 } }));
    const distance = highlight.mock.calls.at(-1)?.[0] as number;
    expect(distance).toBeGreaterThan(600);
    expect(distance).toBeLessThan(800);
    await waitFor(() => expect(screen.getByTestId('elevation-cursor')).toBeInTheDocument());
    act(() => hover.handler?.(null));
    expect(highlight).toHaveBeenLastCalledWith(null);
  });

  it('409 profile_not_ready arată mesajul', async () => {
    server.use(
      http.get(url, () =>
        HttpResponse.json(
          { error: { code: 'profile_not_ready', message: 'not ready', details: {} } },
          { status: 409 },
        ),
      ),
    );
    renderSection();
    expect(
      await screen.findByText('Profilul de altitudine nu e disponibil încă.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reîncearcă' })).not.toBeInTheDocument();
  });

  it('o eroare arată mesajul și „Reîncearcă”, care cere din nou profilul', async () => {
    let calls = 0;
    server.use(
      http.get(url, () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            { error: { code: 'internal_error', message: 'boom', details: {} } },
            { status: 500 },
          );
        }
        return HttpResponse.json(PROFILE);
      }),
    );
    renderSection();
    expect(
      await screen.findByText('Profilul de altitudine nu a putut fi încărcat.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    expect(await screen.findByTestId('elevation-chart')).toBeInTheDocument();
  });
});

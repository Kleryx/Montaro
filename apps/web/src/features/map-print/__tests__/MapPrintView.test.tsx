import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';
import { FULL } from '@/features/trail-page/__tests__/fixtures';
import type { TrailDetail } from '@/features/trail-page/api';

import { MapPrintView } from '../MapPrintView';
import { PrintRenderError } from '../render';

const capture = vi.fn<(center: [number, number], zoom: number) => Promise<string>>();
const destroy = vi.fn();
const createPrintRenderer = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('../render', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../render')>()),
  createPrintRenderer: (...args: unknown[]) => createPrintRenderer(...args) as unknown,
}));
vi.mock('../fonts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../fonts')>()),
  loadPdfFonts: () => Promise.resolve({ regular: 'font', bold: 'font' }),
}));
const save = vi.fn();
const buildPrintPdf = vi.fn((input: { images: readonly string[] }) => {
  void input;
  return { save };
});
vi.mock('../pdf', () => ({
  buildPrintPdf: (input: { images: readonly string[] }) => buildPrintPdf(input),
}));

const CONFIG = {
  data_version: '2026-12-01',
  tiles_base_url: 'https://tiles.montaro.test',
  sources: { basemap: 'https://tiles.montaro.test/basemap.json' },
  sprite: null,
  glyphs: null,
  attribution: ['© OpenStreetMap contributors'],
  max_bounds: [19.5, 43.3, 30.5, 48.6],
};

/** 1° of longitude at 45° is about 78.7 km. */
function eastward(km: number): TrailDetail {
  const end = 25 + (km * 1000) / 78_715;
  return {
    ...FULL,
    geometry: {
      type: 'MultiLineString',
      coordinates: [
        [
          [25, 45],
          [(25 + end) / 2, 45],
          [end, 45],
        ],
      ],
    },
  };
}

function renderView(trail: TrailDetail) {
  return render(
    <NextIntlClientProvider locale="ro" messages={loadMessages('ro')}>
      <QueryClientProvider client={makeQueryClient()}>
        <MapPrintView trail={trail} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  server.use(http.get('*/api/v1/map/config', () => HttpResponse.json(CONFIG)));
  capture.mockResolvedValue('data:image/jpeg;base64,AAAA');
  createPrintRenderer.mockResolvedValue({ capture, destroy });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('MapPrintView', () => {
  it('shows the page count and switches with the scale', async () => {
    const user = userEvent.setup();
    renderView(eastward(20));
    expect(screen.getByText(/Harta are 5 pagini\./)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '1:50.000' }));
    expect(screen.getByText(/Harta are 3 pagini\./)).toBeInTheDocument();
  });

  it('refuses more than 6 pages with the scale-specific message', async () => {
    const user = userEvent.setup();
    renderView(eastward(30));
    expect(
      screen.getByText('Traseul e prea lung pentru tipărire la această scară. Alege 1:50.000.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descarcă PDF' })).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: '1:50.000' }));
    expect(screen.getByRole('button', { name: 'Descarcă PDF' })).toBeEnabled();
  });

  it('says "too long" without a smaller scale to offer at 1:50.000', async () => {
    const user = userEvent.setup();
    renderView(eastward(80));
    await user.click(screen.getByRole('radio', { name: '1:50.000' }));
    expect(screen.getByText('Traseul e prea lung pentru tipărire.')).toBeInTheDocument();
  });

  it('renders every page, then saves one PDF', async () => {
    const user = userEvent.setup();
    renderView(eastward(8));
    const button = screen.getByRole('button', { name: 'Descarcă PDF' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await screen.findByText('PDF-ul e gata și a fost trimis spre descărcare.');
    expect(capture).toHaveBeenCalledTimes(2);
    expect(buildPrintPdf.mock.calls[0]?.[0].images).toHaveLength(2);
    expect(save).toHaveBeenCalledWith(`montaro-${FULL.slug}-1-25000-portrait.pdf`);
    expect(destroy).toHaveBeenCalledTimes(1);
    const options = createPrintRenderer.mock.calls[0]?.[0] as { pixelRatio: number };
    expect(options.pixelRatio).toBeCloseTo(300 / 96, 10);
  });

  it('shows an error, never a success, when the map cannot be drawn', async () => {
    const user = userEvent.setup();
    createPrintRenderer.mockRejectedValue(new PrintRenderError('no-webgl'));
    renderView(eastward(2));
    const button = screen.getByRole('button', { name: 'Descarcă PDF' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Browserul nu poate desena harta (lipsește WebGL), așa că PDF-ul nu poate fi generat.',
    );
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByText(/PDF-ul e gata/)).not.toBeInTheDocument();
  });

  it('fails the PDF when a page has missing tiles', async () => {
    const user = userEvent.setup();
    capture.mockRejectedValueOnce(new PrintRenderError('tiles'));
    renderView(eastward(2));
    const button = screen.getByRole('button', { name: 'Descarcă PDF' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(/nu s-a putut încărca/);
    expect(save).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});

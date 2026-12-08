import { render, screen, within } from '@testing-library/react';
import jsQR from 'jsqr';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { FULL, MINIMAL } from '@/features/trail-page/__tests__/fixtures';
import type { TrailDetail } from '@/features/trail-page/api';

import { PRINT_CSS } from '../print';
import { qrMatrix, qrPath } from '../qr';
import { TrailCard } from '../TrailCard';

const URL_OF_TRAIL = 'https://montaro.test/trails/bucegi-cabana-exemplu';
const GENERATED = new Date('2026-12-08T09:00:00Z');

function renderCard(
  trail: TrailDetail,
  locale: 'ro' | 'en' = 'ro',
  url: string | null = URL_OF_TRAIL,
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <TrailCard trail={trail} trailUrl={url} generatedAt={GENERATED} />
    </NextIntlClientProvider>,
  );
}

/** Rasterizes the rendered SVG path (what is actually printed) and decodes it. */
function decodeRenderedQr(container: HTMLElement): string | null {
  const svg = container.querySelector('svg[data-qr-text]');
  if (!svg) return null;
  const [, , widthText] = (svg.getAttribute('viewBox') ?? '').split(' ');
  const full = Number(widthText);
  const path = svg.querySelector('path');
  const quiet = 2;
  const scale = 8;
  const pixels = new Uint8ClampedArray(full * scale * full * scale * 4).fill(255);
  for (const [, x, y, w] of (path?.getAttribute('d') ?? '').matchAll(/M(\d+) (\d+)h(\d+)v1/g)) {
    for (let row = 0; row < scale; row += 1) {
      for (let col = 0; col < Number(w) * scale; col += 1) {
        const px = (Number(x) + quiet) * scale + col;
        const py = (Number(y) + quiet) * scale + row;
        const i = (py * full * scale + px) * 4;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
      }
    }
  }
  return jsQR(pixels, full * scale, full * scale)?.data ?? null;
}

describe('TrailCard', () => {
  it('shows every element of the card', () => {
    renderCard(FULL);
    expect(screen.getByRole('heading', { level: 1, name: FULL.name })).toBeInTheDocument();
    expect(screen.getByText('bandă roșie')).toBeInTheDocument();
    expect(screen.getByText('9,8 km')).toBeInTheDocument();
    expect(screen.getByText('1.100 m')).toBeInTheDocument();
    expect(screen.getByText('150 m')).toBeInTheDocument();
    expect(screen.getByText('4 h 0 min')).toBeInTheDocument();
    // Huts and water only, with the distance from the start; the peak is not listed.
    expect(screen.getByText(/Cabană: Cabana Exemplu · 4,2 km de la start/)).toBeInTheDocument();
    expect(screen.queryByText(/Vârful Exemplu/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '112' })).toHaveAttribute('href', 'tel:112');
    expect(screen.getByRole('link', { name: '0725 826 668' })).toHaveAttribute(
      'href',
      'tel:+40725826668',
    );
    expect(
      screen.getByText(
        'Informațiile pot fi depășite. Verifică pagina traseului înainte de plecare.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Generat la 8 decembrie 2026/)).toBeInTheDocument();
    expect(screen.getByText(/© OpenStreetMap contributors/)).toBeInTheDocument();
  });

  it('shows the start coordinates in decimal and degrees-minutes-seconds', () => {
    renderCard(FULL);
    expect(screen.getByText('Zecimal: 45.400000, 25.450000')).toBeInTheDocument();
    expect(screen.getByText(/Grade-minute-secunde: 45°24′00″ N, 25°27′00″ E/)).toBeInTheDocument();
  });

  it('encodes the URL of the trail page in a QR code that decodes back', () => {
    const { container } = renderCard(FULL);
    const qr = screen.getByRole('img', { name: /Cod QR spre pagina traseului/ });
    expect(qr).toHaveAttribute('data-qr-text', URL_OF_TRAIL);
    expect(decodeRenderedQr(container)).toBe(URL_OF_TRAIL);
    expect(qrPath(qrMatrix(URL_OF_TRAIL))).toBe(qr.querySelector('path')?.getAttribute('d'));
  });

  it('shows "necunoscut" for every missing value and never a 0', () => {
    renderCard(MINIMAL);
    const stats = screen.getAllByRole('definition');
    expect(stats).toHaveLength(4);
    for (const stat of stats) expect(stat).toHaveTextContent('necunoscut');
    expect(screen.queryByText(/\b0 m\b/)).not.toBeInTheDocument();
    const start = screen.getByRole('region', { name: 'Coordonatele startului' });
    expect(within(start).getByText('necunoscut')).toBeInTheDocument();
    const places = screen.getByRole('region', { name: 'Puncte importante' });
    expect(within(places).getByText('necunoscut')).toBeInTheDocument();
  });

  it('is available in English', () => {
    renderCard(FULL, 'en');
    expect(
      screen.getByText(/Mountain hut: Cabana Exemplu · 4\.2 km from the start/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Information may be out of date/)).toBeInTheDocument();
    expect(screen.getByText('Start coordinates')).toBeInTheDocument();
  });

  it('omits the QR code until the page URL is known', () => {
    const { container } = renderCard(FULL, 'ro', null);
    expect(container.querySelector('svg[data-qr-text]')).toBeNull();
  });

  it('prints on one A6 landscape page and hides everything else', () => {
    expect(PRINT_CSS).toMatch(/@page\s*{\s*size:\s*148mm 105mm;\s*margin:\s*0;/);
    expect(PRINT_CSS).toMatch(/body \* \{ visibility: hidden/);
  });
});

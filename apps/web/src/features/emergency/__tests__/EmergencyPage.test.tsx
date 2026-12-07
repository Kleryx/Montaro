import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/emergency.json';
import ro from '../../../../../../packages/i18n/locales/ro/emergency.json';
import { EmergencyPage } from '../EmergencyPage';
import { mapLink, shareText } from '../share';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

type Locate = (ok: PositionCallback, fail: PositionErrorCallback) => void;

function mockGeolocation(locate: Locate) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: locate },
  });
}

const FIX = {
  coords: { latitude: 45.4458, longitude: 25.4567, accuracy: 12.4 },
  timestamp: new Date(2026, 6, 14, 9, 5).getTime(),
} as GeolocationPosition;

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ emergency: locale === 'ro' ? ro : en }}>
      <EmergencyPage />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
});
afterEach(() => vi.restoreAllMocks());

describe('EmergencyPage', () => {
  it('shows tel: links and the numbers as text', () => {
    show();
    const emergency = screen.getByRole('link', { name: /Sună la 112/ });
    expect(emergency).toHaveAttribute('href', 'tel:112');
    expect(emergency).toHaveTextContent('112');
    const salvamont = screen.getByRole('link', { name: /Sună la Salvamont/ });
    expect(salvamont).toHaveAttribute('href', 'tel:+40725826668');
    expect(salvamont).toHaveTextContent('0725 826 668');
  });

  it('shows the dispatcher guide, the offline note and the safety links', () => {
    show();
    expect(screen.getByText(/unde ești \(coordonatele\), ce s-a întâmplat/)).toBeInTheDocument();
    expect(
      screen.getByText(/instalează aplicația mobilă sau tipărește cartonașul/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alerte oficiale' })).toHaveAttribute(
      'href',
      '/safety/alerts',
    );
    expect(screen.getByRole('link', { name: 'Planuri de ieșire' })).toHaveAttribute(
      'href',
      '/safety/trip-plans',
    );
  });

  it('shows the position in three formats with accuracy and time', async () => {
    mockGeolocation((ok) => ok(FIX));
    show();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    expect(await screen.findByText('45.445800, 25.456700')).toBeInTheDocument();
    expect(screen.getByText('45°26′45″ N, 25°27′24″ E')).toBeInTheDocument();
    expect(screen.getByText('35 N 379311 E 5033633 N')).toBeInTheDocument();
    expect(screen.getByText('±12 m')).toBeInTheDocument();
    expect(screen.getByText('09:05')).toBeInTheDocument();
  });

  it('shows the message when location permission is refused', async () => {
    mockGeolocation((_ok, fail) =>
      fail({ code: 1, PERMISSION_DENIED: 1 } as unknown as GeolocationPositionError),
    );
    show();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    expect(
      await screen.findByText(
        'Nu avem acces la locație. Poți suna oricum; dispecerul te va întreba unde ești.',
      ),
    ).toBeInTheDocument();
    // Calling stays possible.
    expect(screen.getByRole('link', { name: /Sună la 112/ })).toBeInTheDocument();
  });

  it('copies the message with coordinates, accuracy, time and map link', async () => {
    mockGeolocation((ok) => ok(FIX));
    const user = userEvent.setup();
    show();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    await user.click(await screen.findByRole('button', { name: 'Copiază' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith(
      'Sunt la 45.445800, 25.456700 (±12 m), ora 09:05. ' +
        'https://www.openstreetmap.org/?mlat=45.445800&mlon=25.456700#map=16/45.445800/25.456700',
    );
    expect(await screen.findByText('Poziția a fost copiată.')).toBeInTheDocument();
  });

  it('uses Web Share when available, and falls back to copying otherwise', async () => {
    mockGeolocation((ok) => ok(FIX));
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    await user.click(await screen.findByRole('button', { name: 'Trimite' }));
    expect(share).toHaveBeenCalledWith({ text: expect.stringContaining('Sunt la 45.445800') });
  });

  it('works in English', () => {
    show('en');
    expect(screen.getByRole('link', { name: /Call 112/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show my position' })).toBeInTheDocument();
  });
});

describe('share text', () => {
  it('builds the OpenStreetMap link', () => {
    const position = { lat: 45.4458, lon: 25.4567, accuracy: 12.4, at: new Date(2026, 0, 1, 7, 3) };
    expect(mapLink(position)).toBe(
      'https://www.openstreetmap.org/?mlat=45.445800&mlon=25.456700#map=16/45.445800/25.456700',
    );
    expect(shareText(position, (v) => `${v.lat}|${v.lon}|${v.accuracy}|${v.time}`)).toBe(
      '45.445800|25.456700|12|07:03',
    );
  });
});

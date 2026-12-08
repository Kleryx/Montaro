import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/emergency.json';
import ro from '../../../../../../packages/i18n/locales/ro/emergency.json';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { EmergencyPage } from '../EmergencyPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const FIX = {
  coords: { latitude: 45.4, longitude: 25.45, accuracy: 12.4 },
  timestamp: new Date(2026, 6, 14, 9, 5).getTime(),
} as GeolocationPosition;

// About 1.2 km south-west of the hut, so the position is described as "sud-vest".
const HUT = { lon: 25.45 + 0.0108, lat: 45.4 + 0.0108 * 0.7 };

function hut(overrides: Record<string, unknown> = {}) {
  return {
    id: 'poi-1',
    category: 'alpine_hut',
    name: 'Cabana X',
    ele_m: 1500,
    geometry: { type: 'Point', coordinates: [HUT.lon, HUT.lat] },
    distance_m: 1200,
    bearing_deg: 45,
    ...overrides,
  };
}

function nearby(items: unknown[], capture?: (url: URL) => void) {
  server.use(
    http.get(`${API_URL}/api/v1/pois/nearby`, ({ request }) => {
      capture?.(new URL(request.url));
      return HttpResponse.json({ items });
    }),
  );
}

function show(locale: 'ro' | 'en' = 'ro') {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (ok: PositionCallback) => ok(FIX) },
  });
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

describe('position description in the emergency screen', () => {
  it('asks for nearby landmarks and shows the description under the coordinates', async () => {
    let url: URL | undefined;
    nearby([hut()], (u) => (url = u));
    show();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    expect(await screen.findByText(/La 1,\d km sud-vest de Cabana X \(1500 m\)\./)).toBeVisible();
    expect(url?.searchParams.get('radius_m')).toBe('5000');
    expect(url?.searchParams.get('lon')).toBe('25.45');
    expect(url?.searchParams.get('lat')).toBe('45.4');
    expect(url?.searchParams.get('categories')).toBe(
      'peak,alpine_hut,wilderness_hut,shelter,saddle,place,lake,mountain_rescue',
    );
  });

  it('includes the description in the copied text', async () => {
    nearby([hut()]);
    const user = userEvent.setup();
    show();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    await screen.findByText(/de Cabana X/);
    await user.click(screen.getByRole('button', { name: 'Copiază' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const sent = String(writeText.mock.calls[0]?.[0]);
    expect(sent).toMatch(
      /^Sunt la 45\.400000, 25\.450000 \(±12 m\), ora 09:05\. https:\/\/www\.openstreetmap\.org/,
    );
    expect(sent).toMatch(/ La 1,\d km sud-vest de Cabana X \(1500 m\)\.$/);
  });

  it('describes in English', async () => {
    nearby([hut()]);
    show('en');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Show my position' }));
    expect(await screen.findByText(/1\.\d km south-west of Cabana X \(1500 m\)\./)).toBeVisible();
  });

  it('shows the message when there are no landmarks, and leaves it out of the sent text', async () => {
    nearby([hut({ name: null })]);
    const user = userEvent.setup();
    show();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    expect(
      await screen.findByText('Nu am găsit repere în apropiere. Folosește coordonatele.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Copiază' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(String(writeText.mock.calls[0]?.[0])).not.toContain('repere');
  });

  it('shows the message when the request fails (no internet)', async () => {
    server.use(http.get(`${API_URL}/api/v1/pois/nearby`, () => HttpResponse.error()));
    show();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Arată poziția mea' }));
    expect(
      await screen.findByText('Nu am găsit repere în apropiere. Folosește coordonatele.'),
    ).toBeVisible();
    // The coordinates stay available.
    expect(screen.getByText('45.400000, 25.450000')).toBeInTheDocument();
  });

  it('shows the message on an API error', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/pois/nearby`, () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    show('en');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Show my position' }));
    expect(
      await screen.findByText('No landmarks found nearby. Use the coordinates.'),
    ).toBeVisible();
  });
});

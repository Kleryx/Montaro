import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import enPlaces from '../../../../../../packages/i18n/locales/en/places.json';
import roPlaces from '../../../../../../packages/i18n/locales/ro/places.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { PlacePage } from '../PlacePage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
// The visible peaks section has its own tests (features/visible-peaks); here it stays out of the way.
vi.mock('../../visible-peaks/VisiblePeaksSection', () => ({ VisiblePeaksSection: () => null }));
vi.mock('../PlaceMap', () => ({
  PlaceMap: ({ lon, lat }: { lon: number; lat: number }) => (
    <div data-testid="map">{`${lon},${lat}`}</div>
  ),
}));

const HUT_NOTICE = 'Programul și locurile disponibile se confirmă direct cu cabana.';

const UNKNOWN_FACTS = {
  opening_hours: null,
  website: null,
  phone: null,
  capacity: null,
  drinking_water: null,
};

const TRAIL = {
  id: 't1',
  slug: 'busteni-omu',
  name: 'Bușteni – Vârful Omu',
  marking: { shape: 'stripe', color: 'red' },
  length_m: 9800,
};

function place(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    category: 'alpine_hut',
    name: 'Cabana Exemplu',
    ele_m: 1650,
    geometry: { type: 'Point', coordinates: [25.47, 45.42] },
    facts: UNKNOWN_FACTS,
    areas: [{ id: 'a1', kind: 'county', name: 'Brașov' }],
    trails: [{ trail: TRAIL, distance_from_trail_m: 35 }],
    source: { osm_type: 'node', osm_id: 1, osm_url: 'https://www.openstreetmap.org/node/1' },
    attribution: ['© OpenStreetMap contributors (ODbL)'],
    ...overrides,
  };
}

function serve(body: JsonBodyType, status = 200) {
  server.use(http.get(`${API_URL}/api/v1/pois/p1`, () => HttpResponse.json(body, { status })));
}

function show(locale: 'ro' | 'en' = 'ro') {
  const messages = { common, places: locale === 'ro' ? roPlaces : enPlaces };
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <QueryClientProvider client={makeQueryClient()}>
        <PlacePage id="p1" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('PlacePage', () => {
  it('arată numele, categoria ca text, altitudinea, harta și sursa OSM', async () => {
    serve(place());
    show();
    expect(await screen.findByRole('heading', { level: 1, name: 'Cabana Exemplu' })).toBeVisible();
    expect(screen.getByText('Cabană')).toBeVisible();
    expect(screen.getByText(/1\.650 m/)).toBeVisible();
    expect(screen.getByTestId('map')).toHaveTextContent('25.47,45.42');
    expect(screen.getByText(/© OpenStreetMap contributors/)).toBeVisible();
    expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/node/1',
    );
  });

  it('arată „necunoscut” pentru fiecare fapt lipsă, nu 0', async () => {
    serve(place());
    show();
    const facts = (await screen.findByText('Informații')).closest('section') as HTMLElement;
    expect(within(facts).getAllByText('necunoscut')).toHaveLength(5);
    expect(facts).not.toHaveTextContent(/\b0\b/);
  });

  it('arată faptele cunoscute', async () => {
    serve(
      place({
        facts: {
          opening_hours: 'Mo-Su 08:00-20:00',
          website: 'https://exemplu.ro',
          phone: '+40 700 000 000',
          capacity: 40,
          drinking_water: true,
        },
      }),
    );
    show();
    expect(await screen.findByText('Mo-Su 08:00-20:00')).toBeVisible();
    expect(screen.getByRole('link', { name: 'https://exemplu.ro' })).toBeVisible();
    expect(screen.getByRole('link', { name: '+40 700 000 000' })).toHaveAttribute(
      'href',
      'tel:+40700000000',
    );
    expect(screen.getByText('40 de locuri')).toBeVisible();
    expect(screen.getByText('Da')).toBeVisible();
    expect(screen.queryByText('necunoscut')).toBeNull();
  });

  it('pentru cabane arată textul fix, iar pentru alte categorii nu', async () => {
    serve(place());
    const { unmount } = show();
    expect(await screen.findByText(HUT_NOTICE)).toBeVisible();
    unmount();
    serve(place({ category: 'peak', name: 'Vârful Omu' }));
    show();
    expect(await screen.findByRole('heading', { level: 1, name: 'Vârful Omu' })).toBeVisible();
    expect(screen.queryByText(HUT_NOTICE)).toBeNull();
  });

  it('textul fix pentru cabane există și în engleză', async () => {
    serve(place());
    show('en');
    expect(
      await screen.findByText(
        'Opening hours and available places must be confirmed directly with the hut.',
      ),
    ).toBeVisible();
    expect(screen.getAllByText('unknown').length).toBeGreaterThan(0);
  });

  it('listează traseele ca legături cu marcaj, lungime și distanță', async () => {
    serve(place());
    show();
    const link = await screen.findByRole('link', { name: /Bușteni – Vârful Omu/ });
    expect(link).toHaveAttribute('href', '/trails/busteni-omu');
    expect(link).toHaveTextContent('bandă roșie');
    expect(link).toHaveTextContent('9,8 km');
    expect(link).toHaveTextContent('la 35 m de traseu');
  });

  it('lungimea necunoscută a unui traseu nu devine 0', async () => {
    serve(place({ trails: [{ trail: { ...TRAIL, length_m: null }, distance_from_trail_m: 10 }] }));
    show();
    const link = await screen.findByRole('link', { name: /Bușteni/ });
    expect(link).toHaveTextContent('lungime necunoscută');
  });

  it('fără trasee și fără zone spune asta, fără să inventeze', async () => {
    serve(place({ trails: [], areas: [], ele_m: null, name: null }));
    show();
    expect(await screen.findByRole('heading', { level: 1, name: 'Loc fără nume' })).toBeVisible();
    expect(screen.getByText(/Niciun traseu cunoscut/)).toBeVisible();
    expect(screen.getByText('necunoscute')).toBeVisible();
    expect(screen.getByText('necunoscută')).toBeVisible();
  });

  it('slotul HutStatusSection nu afișează nimic', async () => {
    const { HutStatusSection } = await import('../../hut-status/HutStatusSection');
    expect(HutStatusSection({ placeId: 'p1' })).toBeNull();
  });

  it('404 arată un mesaj, nu o pagină goală', async () => {
    serve({ error: { code: 'not_found', message: 'Place not found.', details: {} } }, 404);
    show();
    expect(await screen.findByText('Nu am găsit acest loc.')).toBeVisible();
  });

  it('eroarea de rețea sau de server arată eroarea și buton de reîncercare', async () => {
    serve({ error: { code: 'internal', message: 'x', details: {} } }, 500);
    show();
    expect(await screen.findByText(/nu a putut fi încărcat/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeVisible();
  });
});

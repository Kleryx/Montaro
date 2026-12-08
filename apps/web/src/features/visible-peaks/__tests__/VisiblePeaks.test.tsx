import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { cardinal } from '../api';
import { VisiblePeaksSection } from '../VisiblePeaksSection';

const PLACE_URL = `${API_URL}/api/v1/pois/p1`;
const PEAKS_URL = `${API_URL}/api/v1/pois/p1/visible-peaks`;
const NOTICE =
  'Calculat din modelul de teren. Vizibilitatea reală depinde de vreme, vegetație și clădiri.';

function place(category: string) {
  return {
    id: 'p1',
    category,
    name: 'Vârful Omu',
    ele_m: 2505,
    geometry: { type: 'Point', coordinates: [25.4567, 45.4458] },
    facts: {
      opening_hours: null,
      website: null,
      phone: null,
      capacity: null,
      drinking_water: null,
    },
    areas: [],
    trails: [],
    source: { osm_type: 'node', osm_id: 1, osm_url: 'https://www.openstreetmap.org/node/1' },
  };
}

const PEAKS = {
  items: [
    {
      poi_id: 'k1',
      name: 'Vârful Caraiman',
      ele_m: 2384,
      distance_m: 4200,
      bearing_deg: 44,
      elevation_angle_deg: -1.2,
    },
    {
      poi_id: 'k2',
      name: 'Vârful Moldoveanu',
      ele_m: 2544,
      distance_m: 41_830,
      bearing_deg: 268,
      elevation_angle_deg: 0.05,
    },
  ],
  observer: { lon: 25.4567, lat: 45.4458, ele_m: 2506.7 },
  notice: 'model_based',
};

function serve(category: string, peaks: JsonBodyType, status = 200) {
  let peakCalls = 0;
  server.use(
    http.get(PLACE_URL, () => HttpResponse.json(place(category))),
    http.get(PEAKS_URL, () => {
      peakCalls += 1;
      return HttpResponse.json(peaks, { status });
    }),
  );
  return () => peakCalls;
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <VisiblePeaksSection placeId="p1" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('VisiblePeaksSection', () => {
  it('afișează lista, banda panoramică și textul fix', async () => {
    serve('peak', PEAKS);
    show();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Vârfuri care se văd de aici' }),
    ).toBeVisible();
    expect(screen.getByText(NOTICE)).toBeVisible();

    const list = await screen.findByRole('list', {
      name: 'Vârfuri vizibile, în ordinea direcției',
    });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Vârful Caraiman');
    expect(items[0]).toHaveTextContent('2.384 m');
    expect(items[0]).toHaveTextContent('4,2 km');
    expect(items[0]).toHaveTextContent('NE (44°)');
    expect(items[1]).toHaveTextContent('Vârful Moldoveanu');
    expect(items[1]).toHaveTextContent('41,8 km');
    expect(items[1]).toHaveTextContent('V (268°)');

    const band = screen.getByRole('img', { name: /Bandă panoramică 0–360°, cu 2 vârfuri/ });
    const marks = within(band).getAllByTestId('panorama-mark');
    expect(marks.map((mark) => mark.getAttribute('data-bearing'))).toEqual(['44', '268']);
    expect(marks.map((mark) => mark.textContent)).toEqual(['1', '2']);
    expect(screen.getByText(/© OpenStreetMap contributors/)).toBeVisible();
  });

  it('eroarea 503 afișează „Calculul nu e disponibil acum”', async () => {
    serve('viewpoint', { error: { code: 'computation_timeout', message: 'x', details: {} } }, 503);
    show();
    expect(await screen.findByText('Calculul nu e disponibil acum.')).toBeVisible();
    expect(screen.getByText(NOTICE)).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeVisible();
  });

  it('reîncercarea cere din nou calculul', async () => {
    const calls = serve(
      'peak',
      { error: { code: 'provider_not_configured', message: 'x', details: {} } },
      503,
    );
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Reîncearcă' }));
    await screen.findByText('Calculul nu e disponibil acum.');
    expect(calls()).toBe(2);
  });

  it('altă eroare afișează un mesaj de încărcare, nu un succes', async () => {
    serve('peak', { error: { code: 'internal_error', message: 'x', details: {} } }, 500);
    show();
    expect(await screen.findByText('Vârfurile vizibile nu au putut fi încărcate.')).toBeVisible();
  });

  it('fără vârfuri vizibile spune asta, fără să inventeze', async () => {
    serve('peak', { ...PEAKS, items: [] });
    show();
    expect(
      await screen.findByText('Modelul de teren nu arată niciun vârf cu nume vizibil de aici.'),
    ).toBeVisible();
    expect(screen.queryByTestId('panorama-band')).not.toBeInTheDocument();
  });

  it('la alte locuri (cabane) nu afișează nimic și nu cere calculul', async () => {
    const calls = serve('alpine_hut', PEAKS);
    const { container } = show();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container).toBeEmptyDOMElement();
    expect(calls()).toBe(0);
  });

  it('în engleză', async () => {
    serve('peak', PEAKS);
    show('en');
    expect(
      await screen.findByText(
        'Computed from the terrain model. Actual visibility depends on weather, vegetation and buildings.',
      ),
    ).toBeVisible();
    expect(await screen.findByText('W (268°)')).toBeVisible();
  });

  it('direcția cardinală', () => {
    expect(cardinal(0)).toBe('n');
    expect(cardinal(22)).toBe('n');
    expect(cardinal(23)).toBe('ne');
    expect(cardinal(180)).toBe('s');
    expect(cardinal(338)).toBe('n');
    expect(cardinal(315)).toBe('nw');
  });
});

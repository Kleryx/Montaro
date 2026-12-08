import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { WeekOverview } from '../WeekOverview';

const URL_WEEK = `${API_URL}/api/v1/trails/traseu-test/weather/week`;

function day(offset: number, overrides: Record<string, unknown> = {}) {
  return {
    date: `2026-12-${String(8 + offset).padStart(2, '0')}`,
    point: 'highest',
    temperature_min_c: -3,
    temperature_max_c: 4.5,
    precipitation_sum_mm: 0.2,
    wind_gusts_max_kmh: 20,
    thunderstorm_hours: 0,
    freezing_level_min_m: 3000,
    flags: [],
    ...overrides,
  };
}

function week(days: unknown[]) {
  return {
    provider: {
      id: 'open_meteo',
      name: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      url: 'https://open-meteo.com',
    },
    generated_at: null,
    fetched_at: '2026-12-08T06:40:00Z',
    stale: false,
    days,
  };
}

function renderWeek(locale: 'ro' | 'en' = 'ro', onSelect: (date: string) => void = () => {}) {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <WeekOverview slug="traseu-test" selected="2026-12-08" onSelect={onSelect} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('WeekOverview', () => {
  it('arată semnalele ca text și mențiunea pentru zilele fără semnale', async () => {
    server.use(
      http.get(URL_WEEK, () =>
        HttpResponse.json(
          week([
            day(0, { flags: ['precipitation', 'thunderstorm'] }),
            day(1),
            day(2, { flags: ['wind', 'freezing'] }),
          ]),
        ),
      ),
    );
    renderWeek();
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent('Precipitații de 5 mm sau mai mult');
    expect(rows[1]).toHaveTextContent('Furtuni posibile');
    expect(rows[2]).toHaveTextContent(
      'Prognoza nu arată semnalele de mai sus. Asta nu garantează condiții bune.',
    );
    expect(rows[3]).toHaveTextContent('Rafale de 60 km/h sau mai mari');
    expect(rows[3]).toHaveTextContent('Nivelul de îngheț sub altitudine');
    expect(table).toHaveTextContent('punctul cel mai înalt');
  });

  it('are textele și în engleză', async () => {
    server.use(http.get(URL_WEEK, () => HttpResponse.json(week([day(0, { flags: ['wind'] })]))));
    renderWeek('en');
    expect(await screen.findByText('Gusts of 60 km/h or more')).toBeVisible();
  });

  it('folosește startul când traseul nu are profil', async () => {
    server.use(http.get(URL_WEEK, () => HttpResponse.json(week([day(0, { point: 'start' })]))));
    renderWeek();
    expect(await screen.findByRole('table')).toHaveTextContent('Semnale din prognoză pentru start');
  });

  it('scrie „necunoscut” pentru valorile null, nu 0', async () => {
    server.use(
      http.get(URL_WEEK, () =>
        HttpResponse.json(
          week([
            day(0, {
              temperature_min_c: null,
              temperature_max_c: null,
              precipitation_sum_mm: null,
              wind_gusts_max_kmh: null,
            }),
          ]),
        ),
      ),
    );
    renderWeek();
    const row = within(await screen.findByRole('table')).getAllByRole('row')[1] as HTMLElement;
    expect(within(row).getAllByText('necunoscut')).toHaveLength(3);
    expect(row).not.toHaveTextContent('0 mm');
  });

  it('clic pe o zi o selectează', async () => {
    server.use(http.get(URL_WEEK, () => HttpResponse.json(week([day(0), day(1), day(2)]))));
    const onSelect = vi.fn();
    renderWeek('ro', onSelect);
    await screen.findByRole('table');
    const buttons = screen.getAllByRole('button', { name: /Arată prognoza pentru/ });
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(buttons[2] as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith('2026-12-10');
  });

  it('arată eroarea furnizorului, nu un tabel gol', async () => {
    server.use(
      http.get(URL_WEEK, () =>
        HttpResponse.json(
          { error: { code: 'provider_unavailable', message: 'x', details: {} } },
          { status: 502 },
        ),
      ),
    );
    renderWeek();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Imaginea de ansamblu pe 7 zile nu a putut fi încărcată.',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('spune că furnizorul nu e configurat', async () => {
    server.use(
      http.get(URL_WEEK, () =>
        HttpResponse.json(
          { error: { code: 'provider_not_configured', message: 'x', details: {} } },
          { status: 503 },
        ),
      ),
    );
    renderWeek();
    expect(await screen.findByRole('alert')).toHaveTextContent('nu este disponibilă acum');
  });
});

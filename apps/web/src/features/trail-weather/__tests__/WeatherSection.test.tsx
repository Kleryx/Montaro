import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { describeCode, WMO_CODES } from '../wmo';
import { addDays, forecastDays, todayInRomania } from '../time';
import { WeatherSection } from '../WeatherSection';

const URL_WEATHER = `${API_URL}/api/v1/trails/${FULL.slug}/weather`;
const URL_WEEK = `${URL_WEATHER}/week`;

function hour(date: string, h: number, overrides: Record<string, unknown> = {}) {
  return {
    time: `${date}T${String(h).padStart(2, '0')}:00`,
    temperature_c: -2.5 + (h - 6) * 0.5,
    apparent_temperature_c: -7,
    precipitation_mm: h === 9 ? 1.2 : 0,
    precipitation_probability_pct: 10,
    wind_speed_kmh: 25,
    wind_gusts_kmh: 48,
    weather_code: 3,
    cape_jkg: 0,
    snow_depth_cm: 35,
    is_day: true,
    ...overrides,
  };
}

function point(date: string, kind: string, overrides: Record<string, unknown> = {}) {
  return {
    kind,
    name: kind === 'start' ? 'Poiana Izvoarelor' : null,
    lon: 25.45,
    lat: 45.4,
    ele_m: 1250,
    hourly: Array.from({ length: 24 }, (_, h) => hour(date, h)),
    daily: {
      temperature_min_c: -6.5,
      temperature_max_c: 1.5,
      precipitation_sum_mm: 2.4,
      wind_gusts_max_kmh: 62,
      sunrise: `${date}T07:30`,
      sunset: `${date}T16:50`,
    },
    freezing_level_m: 1800,
    ...overrides,
  };
}

function forecast(date: string, overrides: Record<string, unknown> = {}) {
  return {
    date,
    provider: {
      id: 'open_meteo',
      name: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      url: 'https://open-meteo.com',
    },
    generated_at: '2026-12-08T06:00:00Z',
    fetched_at: '2026-12-08T06:40:00Z',
    stale: false,
    points: [point(date, 'start'), point(date, 'highest', { ele_m: 1960 })],
    ...overrides,
  };
}

function apiError(status: number, code: string, details: Record<string, unknown> = {}) {
  return HttpResponse.json({ error: { code, message: 'x', details } }, { status });
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  // The 7-day overview has its own tests; here it just has to stay quiet.
  server.use(http.get(URL_WEEK, () => HttpResponse.json({}, { status: 404 })));
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <WeatherSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const TODAY = todayInRomania();

describe('WeatherSection', () => {
  it('arată un card pe punct, graficul și tabelul din răspuns', async () => {
    server.use(http.get(URL_WEATHER, () => HttpResponse.json(forecast(TODAY))));
    renderSection();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Vremea pe traseu' }),
    ).toBeVisible();
    const cards = await screen.findByRole('list', { name: 'Prognoza pe puncte ale traseului' });
    const items = within(cards).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByRole('heading', { level: 3 })).toHaveTextContent(
      'Start: Poiana Izvoarelor',
    );
    expect(items[0]).toHaveTextContent('Altitudine: 1.250 m');
    expect(items[0]).toHaveTextContent('Cer acoperit');
    expect(items[0]).toHaveTextContent('-6,5 °C');
    expect(items[0]).toHaveTextContent('1,5 °C');
    expect(items[0]).toHaveTextContent('2,4 mm');
    expect(items[0]).toHaveTextContent('62 km/h');
    expect(items[1]).toHaveTextContent('Punctul cel mai înalt');
    expect(screen.getByRole('img', { name: /Prognoză orară, 06:00–21:00/ })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(17);
    expect(within(table).getByRole('rowheader', { name: '06:00' })).toBeInTheDocument();
    expect(within(table).queryByRole('rowheader', { name: '05:00' })).not.toBeInTheDocument();
    expect(within(table).queryByRole('rowheader', { name: '22:00' })).not.toBeInTheDocument();
  });

  it('scrie „necunoscut” pentru valorile null, nu 0', async () => {
    const empty = {
      temperature_min_c: null,
      temperature_max_c: null,
      precipitation_sum_mm: null,
      wind_gusts_max_kmh: null,
      sunrise: null,
      sunset: null,
    };
    server.use(
      http.get(URL_WEATHER, () =>
        HttpResponse.json(
          forecast(TODAY, {
            points: [
              point(TODAY, 'start', {
                ele_m: null,
                daily: empty,
                freezing_level_m: null,
                hourly: [hour(TODAY, 12, { weather_code: null, temperature_c: null })],
              }),
            ],
          }),
        ),
      ),
    );
    renderSection();
    const [card] = (await screen.findAllByRole('article')) as [HTMLElement];
    // elevation, conditions, min, max, precipitation, gusts, freezing level
    expect(within(card).getAllByText('necunoscut')).toHaveLength(7);
    expect(card).not.toHaveTextContent(/\b0 (°C|mm|km\/h|m)\b/);
  });

  it('arată sursa și ambele ore; generated_at null apare „necunoscut”', async () => {
    server.use(http.get(URL_WEATHER, () => HttpResponse.json(forecast(TODAY))));
    const { unmount } = renderSection();
    expect(
      await screen.findByText(/^Sursa: Open-Meteo\. Prognoză generată: .*\d.*\. Preluată: .*\d/),
    ).toBeVisible();
    expect(screen.getByText(/Weather data by Open-Meteo\.com \(CC BY 4\.0\)/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open-Meteo' })).toHaveAttribute(
      'href',
      'https://open-meteo.com',
    );
    unmount();

    server.use(
      http.get(URL_WEATHER, () => HttpResponse.json(forecast(TODAY, { generated_at: null }))),
    );
    renderSection();
    expect(
      await screen.findByText(/^Sursa: Open-Meteo\. Prognoză generată: necunoscut\. Preluată: /),
    ).toBeVisible();
  });

  it('arată avertizarea când prognoza e din cache (stale)', async () => {
    server.use(http.get(URL_WEATHER, () => HttpResponse.json(forecast(TODAY, { stale: true }))));
    renderSection();
    expect(
      await screen.findByText(
        /Prognoza poate fi depășită: furnizorul nu a răspuns, afișăm ultima variantă salvată\./,
      ),
    ).toBeVisible();
  });

  it('fără stale nu arată avertizarea și arată textul fix de incertitudine', async () => {
    server.use(http.get(URL_WEATHER, () => HttpResponse.json(forecast(TODAY))));
    renderSection();
    await screen.findAllByRole('article');
    expect(screen.queryByText(/Prognoza poate fi depășită/)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Prognozele pentru munte au incertitudine mare. Verifică din nou înainte de plecare.',
      ),
    ).toBeVisible();
  });

  it('schimbarea zilei face o cerere nouă cu data aleasă', async () => {
    const requested: (string | null)[] = [];
    server.use(
      http.get(URL_WEATHER, ({ request }) => {
        const date = new URL(request.url).searchParams.get('date');
        requested.push(date);
        return HttpResponse.json(forecast(date ?? TODAY));
      }),
    );
    renderSection();
    await screen.findAllByRole('article');
    const group = screen.getByRole('group', { name: 'Ziua prognozei' });
    expect(within(group).getAllByRole('button')).toHaveLength(7);
    expect(within(group).getByRole('button', { name: /^Azi/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const tomorrow = addDays(TODAY, 1);
    await userEvent.click(within(group).getAllByRole('button')[1] as HTMLElement);
    await screen.findByText(/Preluată/);
    await vi.waitFor(() => expect(requested).toEqual([TODAY, tomorrow]));
  });

  it('are un mesaj pentru fiecare eroare', async () => {
    const cases: [() => Response, string, boolean][] = [
      [() => apiError(503, 'provider_not_configured'), 'Prognoza nu e disponibilă acum.', false],
      [
        () => apiError(503, 'provider_quota_exceeded', { retry_after_s: 3600 }),
        'Am atins limita zilnică de prognoze. Încearcă după',
        false,
      ],
      [
        () => apiError(502, 'provider_unavailable'),
        'Prognoza nu a putut fi încărcată: furnizorul nu răspunde.',
        true,
      ],
      [() => HttpResponse.error(), 'Prognoza are nevoie de internet.', true],
    ];
    for (const [respond, text, canRetry] of cases) {
      server.use(http.get(URL_WEATHER, () => respond()));
      const { unmount } = renderSection();
      const alert = await screen.findByRole('alert', {}, { timeout: 5000 });
      expect(alert).toHaveTextContent(text);
      expect(screen.queryByRole('button', { name: 'Reîncearcă' }) !== null).toBe(canRetry);
      unmount();
    }
  });

  it('„Reîncearcă” cere din nou prognoza', async () => {
    let fail = true;
    server.use(
      http.get(URL_WEATHER, () =>
        fail ? apiError(502, 'provider_unavailable') : HttpResponse.json(forecast(TODAY)),
      ),
    );
    renderSection();
    await screen.findByRole('alert');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    expect(await screen.findByRole('list', { name: /Prognoza pe puncte/ })).toBeVisible();
  });

  it('nu afișează nimic pentru 404', async () => {
    let called = false;
    server.use(
      http.get(URL_WEATHER, () => {
        called = true;
        return apiError(404, 'not_found');
      }),
    );
    const { container } = renderSection();
    await vi.waitFor(() => expect(called).toBe(true));
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('are text pentru toate codurile WMO folosite, în română și engleză', () => {
    for (const locale of ['ro', 'en'] as const) {
      const codes = (loadMessages(locale)['trail-weather'] as { codes: Record<string, string> })
        .codes;
      for (const code of WMO_CODES) {
        const described = describeCode(code);
        expect(described, `code ${code}`).not.toBeNull();
        expect(codes[described?.key ?? ''], `code ${code} (${locale})`).toBeTruthy();
      }
      expect(describeCode(null)).toBeNull();
      expect(describeCode(1234)).toBeNull();
    }
    expect(forecastDays()).toHaveLength(7);
  });

  it('are titlul în engleză', async () => {
    server.use(http.get(URL_WEATHER, () => HttpResponse.json(forecast(TODAY))));
    renderSection('en');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Weather on the trail' }),
    ).toBeVisible();
    expect(await screen.findByText(/^Source: Open-Meteo\. Forecast generated/)).toBeVisible();
  });
});

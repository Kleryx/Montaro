import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/trail-weather.json';
import type { TrailWeather, WeatherHour, WeatherPoint } from '../api';
import { MountainRisks } from '../MountainRisks';
import { MOUNTAIN_RISK_THRESHOLDS, mountainRisks, stormIntervals } from '../risks';

const DATE = '2027-07-14';

/** An hour where nothing reaches a threshold. */
function hour(h: number, overrides: Partial<WeatherHour> = {}): WeatherHour {
  return {
    time: `${DATE}T${String(h).padStart(2, '0')}:00`,
    temperature_c: 12,
    apparent_temperature_c: 10,
    precipitation_mm: 0,
    precipitation_probability_pct: 10,
    wind_speed_kmh: 15,
    wind_gusts_kmh: 30,
    weather_code: 1,
    cape_jkg: 100,
    snow_depth_cm: 0,
    is_day: true,
    ...overrides,
  };
}

function point(
  kind: WeatherPoint['kind'],
  hours: Record<number, Partial<WeatherHour>> = {},
  overrides: Partial<WeatherPoint> = {},
): WeatherPoint {
  return {
    kind,
    name: null,
    lon: 25.45,
    lat: 45.4,
    ele_m: kind === 'highest' ? 2500 : 1000,
    hourly: Array.from({ length: 24 }, (_, h) => hour(h, hours[h])),
    daily: {
      temperature_min_c: null,
      temperature_max_c: null,
      precipitation_sum_mm: null,
      wind_gusts_max_kmh: null,
      sunrise: null,
      sunset: null,
    },
    freezing_level_m: 3500,
    ...overrides,
  };
}

function weather(points: WeatherPoint[]): TrailWeather {
  return {
    date: DATE,
    provider: { id: 'open_meteo', name: 'Open-Meteo', attribution: 'x', url: 'https://x' },
    generated_at: null,
    fetched_at: '2027-07-14T06:00:00Z',
    stale: false,
    points,
  };
}

const kinds = (w: TrailWeather, maxEle: number | null = 2500) =>
  mountainRisks(w, maxEle).map((risk) => risk.kind);

function show(w: TrailWeather, maxEle: number | null = 2500) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ 'trail-weather': ro }}>
      <MountainRisks weather={w} maxEleM={maxEle} />
    </NextIntlClientProvider>,
  );
}

describe('pragurile riscurilor montane', () => {
  it('pragurile sunt cele din issue', () => {
    expect(MOUNTAIN_RISK_THRESHOLDS).toEqual({
      stormCodes: [95, 96, 99],
      stormCapeJkg: 1000,
      stormProbabilityPct: 40,
      gustsKmh: 60,
      apparentTemperatureC: -10,
      snowDepthCm: 10,
    });
  });

  it('rafalele: exact 60 km/h la punctul cel mai înalt declanșează, 59 nu', () => {
    expect(kinds(weather([point('highest', { 13: { wind_gusts_kmh: 60 } })]))).toEqual(['gusts']);
    expect(kinds(weather([point('highest', { 13: { wind_gusts_kmh: 59 } })]))).toEqual([]);
    // Gusts at the start do not count: the threshold is for the highest point.
    expect(kinds(weather([point('start', { 13: { wind_gusts_kmh: 80 } })]))).toEqual([]);
  });

  it('frigul resimțit: exact −10 °C declanșează, −9 nu', () => {
    expect(kinds(weather([point('start', { 5: { apparent_temperature_c: -10 } })]))).toEqual([
      'cold',
    ]);
    expect(kinds(weather([point('start', { 5: { apparent_temperature_c: -9 } })]))).toEqual([]);
  });

  it('zăpada: exact 10 cm la punctul cel mai înalt declanșează, 9 nu', () => {
    expect(kinds(weather([point('highest', { 8: { snow_depth_cm: 10 } })]))).toEqual(['snow']);
    expect(kinds(weather([point('highest', { 8: { snow_depth_cm: 9 } })]))).toEqual([]);
  });

  it('înghețul: nivelul sub altitudinea maximă declanșează, egal nu', () => {
    expect(kinds(weather([point('highest', {}, { freezing_level_m: 2499 })]))).toEqual([
      'freezing',
    ]);
    expect(kinds(weather([point('highest', {}, { freezing_level_m: 2500 })]))).toEqual([]);
  });

  it('furtuna: codurile 95, 96, 99 declanșează, 94 nu', () => {
    for (const code of [95, 96, 99]) {
      expect(kinds(weather([point('start', { 15: { weather_code: code } })]))).toEqual(['storm']);
    }
    expect(kinds(weather([point('start', { 15: { weather_code: 94 } })]))).toEqual([]);
  });

  it('furtuna: CAPE 1000 și probabilitate 40% declanșează, 999 sau 39% nu', () => {
    const at = (cape: number, pct: number) =>
      kinds(
        weather([point('start', { 15: { cape_jkg: cape, precipitation_probability_pct: pct } })]),
      );
    expect(at(1000, 40)).toEqual(['storm']);
    expect(at(999, 40)).toEqual([]);
    expect(at(1000, 39)).toEqual([]);
  });
});

describe('intervalul de furtună', () => {
  it('unește orele consecutive, din toate punctele, și închide la sfârșitul ultimei ore', () => {
    const w = weather([
      point('start', { 14: { weather_code: 95 }, 15: { weather_code: 95 } }),
      point('highest', { 16: { weather_code: 96 }, 19: { weather_code: 99 } }),
    ]);
    expect(stormIntervals(w.points)).toEqual([
      { from: `${DATE}T14:00`, to: `${DATE}T17:00` },
      { from: `${DATE}T19:00`, to: `${DATE}T20:00` },
    ]);
  });

  it('afișează „Furtuni posibile între 14:00 și 17:00.” ca mesaj critic', () => {
    show(
      weather([
        point('start', {
          14: { weather_code: 95 },
          15: { weather_code: 95 },
          16: { weather_code: 95 },
        }),
      ]),
    );
    const message = screen.getByText('Furtuni posibile între 14:00 și 17:00.');
    const callout = message.closest('[data-variant]') as HTMLElement;
    expect(callout).toHaveAttribute('data-variant', 'critical');
    expect(callout).toHaveAttribute('role', 'alert');
  });
});

describe('valorile lipsă', () => {
  it('null nu produce niciun mesaj', () => {
    const empty: Partial<WeatherHour> = {
      apparent_temperature_c: null,
      precipitation_probability_pct: null,
      wind_gusts_kmh: null,
      weather_code: null,
      cape_jkg: null,
      snow_depth_cm: null,
    };
    const all = Object.fromEntries(Array.from({ length: 24 }, (_, h) => [h, empty]));
    const w = weather([
      point('start', all, { freezing_level_m: null }),
      point('highest', all, { freezing_level_m: null, ele_m: null }),
    ]);
    expect(mountainRisks(w, 2500)).toEqual([]);
    // A freezing level with no known maximum elevation says nothing either.
    expect(
      mountainRisks(weather([point('highest', {}, { freezing_level_m: 1500, ele_m: null })]), null),
    ).toEqual([]);
  });

  it('fără mesaje declanșate nu afișează nimic (nici „fără riscuri”)', () => {
    const { container } = show(weather([point('highest')]));
    expect(container).toBeEmptyDOMElement();
  });
});

describe('MountainRisks', () => {
  it('fiecare mesaj are gravitatea scrisă și iconul, plus textul fix despre model', () => {
    show(
      weather([
        point(
          'highest',
          {
            12: { wind_gusts_kmh: 72, snow_depth_cm: 25 },
            6: { apparent_temperature_c: -12.4 },
            15: { weather_code: 95 },
          },
          { freezing_level_m: 2100 },
        ),
      ]),
      2505,
    );
    const items = within(
      screen.getByRole('region', { name: 'Riscuri meteo la munte' }),
    ).getAllByRole('listitem');
    const read = items.map((item) => ({
      severity: item.querySelector('[data-variant]')?.getAttribute('data-variant'),
      icon: item.querySelector('svg') !== null,
      text: item.textContent,
    }));
    expect(read).toEqual([
      { severity: 'critical', icon: true, text: 'PericolFurtuni posibile între 15:00 și 16:00.' },
      {
        severity: 'warning',
        icon: true,
        text: 'AvertizareNivelul de îngheț prognozat: 2.100 m; traseul urcă la 2.505 m. Pe porțiunile înalte pot fi temperaturi sub 0 °C.',
      },
      {
        severity: 'warning',
        icon: true,
        text: 'AvertizareRafale de până la 72 km/h la altitudine.',
      },
      {
        severity: 'warning',
        icon: true,
        text: 'AvertizareTemperatura resimțită coboară la -12 °C.',
      },
      {
        severity: 'info',
        icon: true,
        text: 'InformareStrat de zăpadă estimat de model: ~25 cm (nu e o observație).',
      },
    ]);
    expect(screen.getByText('Estimări de model; condițiile reale pot diferi.')).toBeInTheDocument();
  });
});

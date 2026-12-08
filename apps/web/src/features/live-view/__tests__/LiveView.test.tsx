import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/live-view.json';
import ro from '../../../../../../packages/i18n/locales/ro/live-view.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { LiveView } from '../LiveView';

// The map has its own tests (LiveMap.test.tsx); here it is only a marker.
vi.mock('../LiveMap', () => ({ LiveMap: () => <div data-testid="live-map" /> }));

const URL = `${API_URL}/api/v1/public/live-shares/tok123`;
const NOW = new Date(2026, 6, 14, 12, 0, 0);
const EMERGENCY_RO =
  'Montaro nu anunță automat serviciile de urgență. Dacă ești îngrijorat, sună la 112.';

const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

function share(
  overrides: Record<string, unknown> = {},
  ageMinutes = 5,
  battery: number | null = 78,
) {
  return {
    label: 'Tura la Omu',
    status: 'active',
    expires_at: new Date(NOW.getTime() + 3_600_000).toISOString(),
    last_position: {
      lon: 25.4567,
      lat: 45.4458,
      accuracy_m: 12.4,
      recorded_at: minutesAgo(ageMinutes),
      battery_pct: battery,
    },
    track: null,
    plan: null,
    ...overrides,
  };
}

function serve(body: JsonBodyType, status = 200) {
  const calls = { count: 0 };
  server.use(
    http.get(URL, () => {
      calls.count += 1;
      return HttpResponse.json(body, { status });
    }),
  );
  return calls;
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ 'live-view': locale === 'ro' ? ro : en }}>
      <QueryClientProvider client={makeQueryClient()}>
        <LiveView token="tok123" />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const clock = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
  });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('LiveView', () => {
  it('arată poziția, vârsta ei, ora și bateria', async () => {
    serve(share());
    show();
    expect(await screen.findByRole('heading', { name: 'Tura la Omu' })).toBeInTheDocument();
    const at = clock(new Date(NOW.getTime() - 5 * 60_000));
    expect(screen.getByTestId('last-position')).toHaveTextContent(`acum 5 min (ora ${at})`);
    expect(screen.getByText('78%')).toBeInTheDocument();
    expect(screen.getByText(/45\.44580, 25\.45670/)).toHaveTextContent('precizie ±12 m');
    expect(screen.getByTestId('live-map')).toBeInTheDocument();
    expect(screen.queryByText(/Nu am primit poziții/)).not.toBeInTheDocument();
  });

  it('bateria necunoscută se arată ca necunoscută, nu ca 0%', async () => {
    serve(share({}, 1, null));
    show();
    await screen.findByTestId('last-position');
    expect(screen.getByText('necunoscută')).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('bateria scăzută are și text, nu doar culoare', async () => {
    serve(share({}, 1, 9));
    show();
    expect(await screen.findByText('9% (scăzută)')).toBeInTheDocument();
  });

  it('fără nicio poziție spune că nu a primit niciuna, fără avertizare cu minute', async () => {
    serve(share({ last_position: null }));
    show();
    expect(await screen.findByText('Încă nu am primit nicio poziție.')).toBeInTheDocument();
    expect(screen.queryByText(/Nu am primit poziții de/)).not.toBeInTheDocument();
  });

  it('avertizează după 15 minute fără poziții', async () => {
    serve(share({}, 20));
    show();
    expect(
      await screen.findByText(
        'Nu am primit poziții de 20 de minute. Telefonul poate fi fără semnal sau descărcat.',
      ),
    ).toBeInTheDocument();
  });

  it('exact 15 minute nu avertizează încă; trecând ceasul peste prag, avertizează', async () => {
    serve(share({}, 15));
    show();
    await screen.findByTestId('last-position');
    expect(screen.queryByText(/Nu am primit poziții de/)).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60_000);
    });
    expect(await screen.findByText(/Nu am primit poziții de 17 minute/)).toBeInTheDocument();
  });

  it('reîmprospătează la 30 de secunde cu o cerere nouă', async () => {
    const calls = serve(share());
    show();
    await screen.findByTestId('last-position');
    expect(calls.count).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_000);
    });
    expect(calls.count).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(calls.count).toBe(2);
  });

  it.each(['ended', 'expired'])(
    'starea %s arată „Partajarea s-a încheiat.” fără hartă',
    async (status) => {
      const calls = serve(share({ status }));
      show();
      expect(await screen.findByText('Partajarea s-a încheiat.')).toBeInTheDocument();
      expect(screen.queryByTestId('live-map')).not.toBeInTheDocument();
      expect(screen.queryByTestId('last-position')).not.toBeInTheDocument();
      // An ended share is not polled again.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(90_000);
      });
      expect(calls.count).toBe(1);
    },
  );

  it('tokenul invalid (404) arată „Linkul nu e valid.”', async () => {
    serve({ error: { code: 'not_found', message: '', details: {} } }, 404);
    show();
    expect(await screen.findByText('Linkul nu e valid.')).toBeInTheDocument();
    expect(screen.queryByTestId('live-map')).not.toBeInTheDocument();
  });

  it('o eroare de rețea la prima încărcare se arată cu buton de reîncercare', async () => {
    server.use(http.get(URL, () => HttpResponse.error()));
    show();
    expect(await screen.findByText(/Nu am putut încărca poziția/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument();
    expect(screen.queryByText('Partajarea s-a încheiat.')).not.toBeInTheDocument();
  });

  it('o reîmprospătare eșuată păstrează ultima poziție și o spune', async () => {
    let fail = false;
    server.use(http.get(URL, () => (fail ? HttpResponse.error() : HttpResponse.json(share()))));
    show();
    await screen.findByTestId('last-position');
    fail = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });
    expect(await screen.findByText(/Nu am putut reîmprospăta poziția/)).toBeInTheDocument();
    expect(screen.getByTestId('last-position')).toBeInTheDocument();
  });

  describe('textul despre 112', () => {
    const phone = () => screen.getByRole('link', { name: 'Sună la 112' });

    it.each([
      ['activă', () => serve(share())],
      ['încheiată', () => serve(share({ status: 'ended' }))],
      ['token invalid', () => serve({ error: { code: 'not_found', message: '' } }, 404)],
    ])('e vizibil când partajarea e %s', async (_name, setup) => {
      setup();
      show();
      await vi.waitFor(() =>
        expect(screen.queryByText('Se încarcă poziția…')).not.toBeInTheDocument(),
      );
      expect(screen.getByText(EMERGENCY_RO)).toBeVisible();
      expect(phone()).toHaveAttribute('href', 'tel:112');
    });

    it('e vizibil și cât se încarcă, și la eroare de rețea', async () => {
      server.use(http.get(URL, () => HttpResponse.error()));
      show();
      expect(screen.getByText(EMERGENCY_RO)).toBeVisible();
      await screen.findByText(/Nu am putut încărca poziția/);
      expect(screen.getByText(EMERGENCY_RO)).toBeVisible();
      expect(phone()).toHaveAttribute('href', 'tel:112');
    });
  });

  it('are textele și în engleză', async () => {
    serve(share({}, 20));
    show('en');
    expect(await screen.findByText(/No positions received for 20 minutes/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Montaro does not automatically alert the emergency services. If you are worried, call 112.',
      ),
    ).toBeVisible();
    expect(screen.getByTestId('last-position')).toHaveTextContent(/^20 min ago \(at \d\d:\d\d\)$/);
  });
});

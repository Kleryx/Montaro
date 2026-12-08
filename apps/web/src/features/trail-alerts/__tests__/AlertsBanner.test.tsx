import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { makeAlert } from '@/features/alerts/__tests__/fixtures';
import type { Alert } from '@/features/alerts/api';
import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AlertsBanner } from '../AlertsBanner';

function serve(items: Alert[]) {
  const urls: URL[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/alerts`, ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json({ items });
    }),
  );
  return urls;
}

function mount(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      timeZone="Europe/Bucharest"
      messages={loadMessages(locale)}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AlertsBanner trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('AlertsBanner', () => {
  it('cere alertele traseului după slug și le sortează după gravitate, cu sursă și dată', async () => {
    const urls = serve([
      makeAlert('info', { severity: 'info' }),
      makeAlert('critic', {
        severity: 'critical',
        source: { name: 'Salvamont Exemplu', url: 'https://salvamont.example.ro/a1' },
        published_at: '2026-11-02T08:30:00Z',
        valid_until: '2026-12-31T20:00:00Z',
      }),
      makeAlert('atentie', { severity: 'warning' }),
    ]);
    mount();

    const cards = await screen.findAllByTestId('alert-card');
    expect(cards.map((card) => card.dataset.severity)).toEqual(['critical', 'warning', 'info']);
    expect(urls[0]?.searchParams.get('trail_slug')).toBe(FULL.slug);

    const first = within(cards[0] as HTMLElement);
    expect(first.getByText(/Critic ·/)).toBeInTheDocument();
    expect(first.getByText('Titlu critic')).toBeInTheDocument();
    expect(first.getByText('Text critic')).toBeInTheDocument();
    const link = first.getByRole('link', { name: 'Salvamont Exemplu' });
    expect(link).toHaveAttribute('href', 'https://salvamont.example.ro/a1');
    expect(first.getByText(/Publicat: .*2026/)).toBeInTheDocument();
    expect(first.getByText(/până la .*2026/)).toBeInTheDocument();
    expect(within(cards[1] as HTMLElement).getByText(/Atenționare ·/)).toBeInTheDocument();
    expect(within(cards[2] as HTMLElement).getByText(/Informare ·/)).toBeInTheDocument();
    // An alert without an end date says so instead of inventing one.
    expect(
      within(cards[2] as HTMLElement).getByText(/fără dată de încheiere cunoscută/),
    ).toBeInTheDocument();
  });

  it('fără alerte arată textul mic, fără a spune că traseul e fără riscuri', async () => {
    serve([]);
    mount();
    expect(
      await screen.findByText(
        'Nu avem alerte oficiale pentru acest traseu. Asta nu înseamnă că traseul e sigur.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('alert-card')).not.toBeInTheDocument();
  });

  it('nu arată alertele expirate sau care nu au început încă', async () => {
    serve([
      makeAlert('veche', { valid_until: '2020-01-01T00:00:00Z' }),
      makeAlert('viitoare', { valid_from: '2099-01-01T00:00:00Z' }),
    ]);
    mount();
    expect(await screen.findByText(/Nu avem alerte oficiale/)).toBeInTheDocument();
    expect(screen.queryByTestId('alert-card')).not.toBeInTheDocument();
  });

  it('o eroare de încărcare nu se arată ca „fără alerte”', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/alerts`, () =>
        HttpResponse.json(
          { error: { code: 'internal', message: 'x', details: {} } },
          { status: 500 },
        ),
      ),
    );
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Nu am putut încărca alertele');
    expect(screen.queryByText(/Nu avem alerte oficiale/)).not.toBeInTheDocument();
  });

  it('în engleză fără traducere arată textul român cu mențiunea', async () => {
    serve([
      makeAlert('ro-only', {
        severity: 'warning',
        title: { ro: 'Drum închis la Bușteni', en: null },
        body: { ro: 'Se lucrează pe drum.', en: null },
      }),
      makeAlert('both', { severity: 'info' }),
    ]);
    mount('en');
    const cards = await screen.findAllByTestId('alert-card');
    const [romanianOnly, translated] = cards as [HTMLElement, HTMLElement];
    expect(within(romanianOnly).getByText('Drum închis la Bușteni')).toHaveAttribute('lang', 'ro');
    expect(within(romanianOnly).getByText('Se lucrează pe drum.')).toBeInTheDocument();
    expect(within(romanianOnly).getByText('Text available only in Romanian')).toBeInTheDocument();
    expect(within(romanianOnly).getByText(/Warning ·/)).toBeInTheDocument();
    expect(within(translated).getByText('Title both')).toBeInTheDocument();
    expect(
      within(translated).queryByText('Text available only in Romanian'),
    ).not.toBeInTheDocument();
  });

  it('în română folosește textul românesc, fără mențiune', async () => {
    serve([makeAlert('x', { title: { ro: 'Titlu RO', en: null } })]);
    mount('ro');
    expect(await screen.findByText('Titlu RO')).toBeInTheDocument();
    expect(screen.queryByText('Text disponibil doar în română')).not.toBeInTheDocument();
  });
});

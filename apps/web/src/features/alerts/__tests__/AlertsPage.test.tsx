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

import { AlertsPage } from '../AlertsPage';
import type { Alert } from '../api';
import { makeAlert } from './fixtures';

vi.mock('../AlertsMap', () => ({
  AlertsMap: ({ alerts }: { alerts: Alert[] }) => (
    <div data-testid="map" data-ids={alerts.map((alert) => alert.id).join(',')} />
  ),
}));

const ALERTS = [
  makeAlert('inchis', { type: 'closure', severity: 'warning' }),
  makeAlert('avalansa', { type: 'avalanche', severity: 'critical' }),
  makeAlert('vreme', { type: 'weather', severity: 'info' }),
  makeAlert('inchis2', { type: 'closure', severity: 'info' }),
];

function mount(items: Alert[] = ALERTS) {
  const urls: URL[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/alerts`, ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json({ items });
    }),
  );
  render(
    <NextIntlClientProvider locale="ro" timeZone="Europe/Bucharest" messages={loadMessages('ro')}>
      <QueryClientProvider client={makeQueryClient()}>
        <AlertsPage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return urls;
}

const titles = () =>
  screen.getAllByTestId('alert-card').map((card) => within(card).getByRole('heading').textContent);

describe('AlertsPage', () => {
  it('listează toate alertele active, cele critice primele, și le pune pe hartă', async () => {
    const urls = mount();
    expect(await screen.findAllByTestId('alert-card')).toHaveLength(4);
    expect(titles()[0]).toBe('Titlu avalansa');
    expect(screen.getByTestId('map').dataset.ids?.split(',')).toHaveLength(4);
    expect(urls[0]?.searchParams.get('bbox')).toBe('19.5,43.3,30.5,48.6');
    expect(screen.getByText('4 alerte active')).toBeInTheDocument();
  });

  it('filtrează pe tip, în listă și pe hartă, și revine la toate', async () => {
    mount();
    const user = userEvent.setup();
    await screen.findAllByTestId('alert-card');

    const closure = screen.getByRole('button', { name: /Închidere/ });
    expect(closure).toHaveAttribute('aria-pressed', 'false');
    await user.click(closure);
    expect(closure).toHaveAttribute('aria-pressed', 'true');
    expect(titles()).toEqual(['Titlu inchis', 'Titlu inchis2']);
    expect(screen.getByTestId('map').dataset.ids).toBe('inchis,inchis2');
    expect(screen.getByText('2 alerte active')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Vreme/ }));
    expect(screen.getAllByTestId('alert-card')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: /Toate tipurile/ }));
    expect(screen.getAllByTestId('alert-card')).toHaveLength(4);
    expect(screen.getByRole('button', { name: /Toate tipurile/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('arată sursa și data fiecărei alerte', async () => {
    mount();
    const cards = await screen.findAllByTestId('alert-card');
    for (const card of cards) {
      expect(within(card).getByRole('link', { name: 'Parcul Național' })).toBeInTheDocument();
      expect(within(card).getByText(/Publicat:/)).toBeInTheDocument();
    }
  });

  it('fără alerte nu pretinde că zonele nu au pericole', async () => {
    mount([]);
    expect(await screen.findByText(/Nu avem alerte oficiale active/)).toBeInTheDocument();
    expect(screen.queryByTestId('alert-card')).not.toBeInTheDocument();
  });

  it('arată eroarea de încărcare și permite reîncercarea', async () => {
    let fail = true;
    server.use(
      http.get(`${API_URL}/api/v1/alerts`, () =>
        fail
          ? HttpResponse.json({ error: { code: 'x', message: 'x', details: {} } }, { status: 500 })
          : HttpResponse.json({ items: [ALERTS[0]] }),
      ),
    );
    render(
      <NextIntlClientProvider locale="ro" messages={loadMessages('ro')}>
        <QueryClientProvider client={makeQueryClient()}>
          <AlertsPage />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Nu am putut încărca alertele');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(await screen.findAllByTestId('alert-card')).toHaveLength(1);
  });
});

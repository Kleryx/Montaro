import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import copy from '../../../../../../packages/i18n/locales/ro/account-connections.json';
import en from '../../../../../../packages/i18n/locales/en/account-connections.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { Connections, type ConnectionsProps } from '../Connections';

const url = (path: string) => `${API_URL}/api/v1${path}`;
const apiError = (code: string) => ({ error: { code, message: code, details: {} } });

function integration(over: Record<string, unknown> = {}) {
  return {
    provider: 'strava',
    name: 'Strava',
    enabled: true,
    connected: false,
    status: null,
    last_sync_at: null,
    last_error: null,
    ...over,
  };
}

function listIntegrations(items: unknown[]) {
  server.use(http.get(url('/integrations'), () => HttpResponse.json({ items })));
}

function renderPage(props: ConnectionsProps = {}) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale="ro"
        messages={{ common, 'account-connections': copy }}
        timeZone="Europe/Bucharest"
      >
        <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
      </NextIntlClientProvider>
    );
  }
  return render(<Connections {...props} />, { wrapper: Wrapper });
}

async function row(name: string) {
  return within(await screen.findByRole('listitem', { name }));
}

describe('pagina Conexiuni', () => {
  it('arată starea și butoanele fiecărui furnizor după răspunsul API', async () => {
    listIntegrations([
      integration({
        connected: true,
        status: 'active',
        last_sync_at: '2026-12-01T10:00:00Z',
      }),
      integration({ provider: 'garmin', name: 'Garmin' }),
      integration({ provider: 'suunto', name: 'Suunto', connected: true, status: 'error' }),
      integration({ provider: 'polar', name: 'Polar', enabled: false }),
    ]);
    renderPage();

    const strava = await row('Strava');
    expect(strava.getByText(copy.status.connected)).toBeInTheDocument();
    expect(strava.getByText(copy.poweredByStrava)).toBeInTheDocument();
    expect(strava.getByText(/Ultima sincronizare: 1 dec\. 2026/)).toBeInTheDocument();
    expect(strava.getByRole('button', { name: 'Sincronizează acum cu Strava' })).toBeEnabled();
    expect(strava.getByRole('button', { name: 'Deconectează contul Strava' })).toBeEnabled();
    expect(strava.queryByRole('link')).not.toBeInTheDocument();

    const garmin = await row('Garmin');
    expect(garmin.getByText(copy.status.disconnected)).toBeInTheDocument();
    expect(garmin.queryByText(copy.poweredByStrava)).not.toBeInTheDocument();
    const connect = garmin.getByRole('link', { name: 'Conectează contul Garmin' });
    const href = new URL(connect.getAttribute('href') ?? '');
    expect(href.pathname).toBe('/api/v1/integrations/garmin/connect');
    expect(href.searchParams.get('next')).toBe('/account/connections');
    expect(garmin.queryByRole('button')).not.toBeInTheDocument();

    const suunto = await row('Suunto');
    expect(suunto.getByText(copy.status.error)).toBeInTheDocument();
    expect(suunto.getByText('Ultima sincronizare: necunoscut')).toBeInTheDocument();
    expect(suunto.getByRole('link', { name: 'Reconectează contul Suunto' })).toBeInTheDocument();
    expect(suunto.getByRole('button', { name: 'Deconectează contul Suunto' })).toBeEnabled();
    expect(suunto.queryByRole('button', { name: /Sincronizează/ })).not.toBeInTheDocument();

    expect(screen.getByText(copy.privacy)).toBeInTheDocument();
  });

  it('dezactivează butonul furnizorilor indisponibili și arată mesajul lor', async () => {
    listIntegrations([integration({ provider: 'wahoo', name: 'Wahoo', enabled: false })]);
    renderPage();
    const wahoo = await row('Wahoo');
    expect(wahoo.getByText(copy.status.unavailable)).toBeInTheDocument();
    expect(wahoo.getByText(copy.unavailableHint)).toBeInTheDocument();
    expect(wahoo.getByRole('button', { name: copy.actions.connect })).toBeDisabled();
    expect(wahoo.queryByRole('link')).not.toBeInTheDocument();
  });

  it('cere confirmare înainte de deconectare', async () => {
    const user = userEvent.setup();
    let deleted = 0;
    let connected = true;
    server.use(
      http.get(url('/integrations'), () =>
        HttpResponse.json({
          items: [integration({ connected, status: connected ? 'active' : null })],
        }),
      ),
      http.delete(url('/integrations/strava'), () => {
        deleted += 1;
        connected = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    const strava = await row('Strava');

    await user.click(strava.getByRole('button', { name: 'Deconectează contul Strava' }));
    const dialog = await screen.findByRole('dialog', { name: 'Deconectezi Strava?' });
    expect(deleted).toBe(0);

    await user.click(within(dialog).getByRole('button', { name: copy.confirm.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deleted).toBe(0);

    await user.click(strava.getByRole('button', { name: 'Deconectează contul Strava' }));
    const again = await screen.findByRole('dialog');
    await user.click(within(again).getByRole('button', { name: copy.confirm.submit }));

    expect(
      await screen.findByText(
        'Contul Strava a fost deconectat. Activitățile importate rămân în Montaro.',
      ),
    ).toBeInTheDocument();
    expect(deleted).toBe(1);
    expect(await strava.findByText(copy.status.disconnected)).toBeInTheDocument();
  });

  it('arată eroarea când deconectarea eșuează', async () => {
    const user = userEvent.setup();
    listIntegrations([integration({ connected: true, status: 'active' })]);
    server.use(
      http.delete(url('/integrations/strava'), () =>
        HttpResponse.json(apiError('csrf_failed'), { status: 403 }),
      ),
    );
    renderPage();
    const strava = await row('Strava');
    await user.click(strava.getByRole('button', { name: 'Deconectează contul Strava' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: copy.confirm.submit }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors.csrf_failed);
    expect(strava.getByText(copy.status.connected)).toBeInTheDocument();
  });

  it('pornește sincronizarea și arată limita de 10 minute la 429', async () => {
    const user = userEvent.setup();
    let calls = 0;
    listIntegrations([integration({ connected: true, status: 'active' })]);
    server.use(
      http.post(url('/integrations/strava/sync'), () => {
        calls += 1;
        return calls === 1
          ? new HttpResponse(null, { status: 202 })
          : HttpResponse.json(apiError('rate_limited'), { status: 429 });
      }),
    );
    renderPage();
    const strava = await row('Strava');
    const button = strava.getByRole('button', { name: 'Sincronizează acum cu Strava' });

    await user.click(button);
    expect(
      await strava.findByText(
        'Sincronizarea cu Strava a pornit. Activitățile noi apar în câteva minute.',
      ),
    ).toBeInTheDocument();

    await user.click(button);
    expect(await strava.findByRole('alert')).toHaveTextContent(copy.errors.rate_limited);
  });

  it('arată mesajul de confirmare pentru ?connected=', async () => {
    listIntegrations([integration({ connected: true, status: 'active' })]);
    renderPage({ connected: 'strava' });
    expect(await screen.findByText('Contul Strava a fost conectat.')).toBeInTheDocument();
  });

  it('ignoră ?connected= cu un furnizor necunoscut', async () => {
    listIntegrations([integration()]);
    renderPage({ connected: 'myspace' });
    await row('Strava');
    expect(screen.queryByText(/a fost conectat/)).not.toBeInTheDocument();
  });

  it('arată mesajul de eroare pentru ?error=', async () => {
    listIntegrations([integration()]);
    renderPage({ error: 'access_denied' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(copy.callback.errorTitle);
    expect(alert).toHaveTextContent(copy.callback.errors.access_denied);
  });

  it('arată mesajul generic pentru un cod ?error= necunoscut', async () => {
    listIntegrations([integration()]);
    renderPage({ error: 'weird_code' });
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.callback.errors.generic);
  });

  it('arată eroarea când lista nu se încarcă, fără furnizori inventați', async () => {
    server.use(
      http.get(url('/integrations'), () =>
        HttpResponse.json(apiError('internal_error'), { status: 500 }),
      ),
    );
    renderPage();
    // A 5xx answer is retried once before the error shows.
    const alert = await screen.findByRole('alert', {}, { timeout: 4000 });
    expect(alert).toHaveTextContent(copy.loadError);
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('are aceleași chei în română și engleză', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      value && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${prefix}${key}.`))
        : [prefix];
    expect(keys(en).sort()).toEqual(keys(copy).sort());
  });
});

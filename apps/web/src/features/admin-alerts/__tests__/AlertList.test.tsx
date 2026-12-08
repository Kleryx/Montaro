import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/admin-alerts.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AlertList, splitAlerts } from '../AlertList';
import type { Alert } from '../schemas';

function alert(id: string, title: string, over: Partial<Alert> = {}): Alert {
  return {
    id,
    type: 'closure',
    severity: 'warning',
    title: { ro: title, en: null },
    body: { ro: 'Text', en: null },
    source: { name: 'Parcul', url: 'https://parc.ro/a' },
    published_at: '2026-11-01T10:00:00Z',
    valid_from: '2026-11-01T10:00:00Z',
    valid_until: null,
    geometry: { type: 'Point', coordinates: [25, 46] },
    trail_ids: [],
    area_ids: [],
    recurrence: null,
    updated_at: '2026-11-01T10:00:00Z',
    ...over,
  };
}

const ACTIVE = alert('a1', 'Drum închis la Bușteni');
const OLD = alert('a2', 'Zăpadă veche', { valid_until: '2026-11-02T10:00:00Z' });
const LATER = alert('a3', 'Lucrări programate', { valid_from: '2099-01-01T00:00:00Z' });

function api(expired: string[] = []) {
  const calls: string[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/alerts`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      calls.push(request.url);
      expect(params.get('bbox')).toBe('19.5,43.3,30.5,48.6');
      const everything = [ACTIVE, OLD, LATER];
      const items =
        params.get('include_expired') === 'true'
          ? everything
          : everything.filter((a) => a.id === 'a1' && !expired.includes(a.id));
      return HttpResponse.json({ items });
    }),
  );
  return calls;
}

function mount(handlers: Partial<Record<'onEdit' | 'onNew' | 'onExpired', () => void>> = {}) {
  const props = { onNew: vi.fn(), onEdit: vi.fn(), onExpired: vi.fn(), ...handlers };
  render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="Europe/Bucharest"
      messages={{ common, 'admin-alerts': ro }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AlertList {...props} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return props;
}

describe('splitAlerts', () => {
  it('active: cele întoarse de API și cele care încep mai târziu; restul sunt expirate', () => {
    const split = splitAlerts([ACTIVE, OLD, LATER], [ACTIVE], new Date('2026-12-01T00:00:00Z'));
    expect(split.active.map((a) => a.id)).toEqual(['a1', 'a3']);
    expect(split.expired.map((a) => a.id)).toEqual(['a2']);
  });
});

describe('lista de alerte', () => {
  it('arată alertele active, apoi pe cele expirate', async () => {
    api();
    mount();
    expect(await screen.findByText('Drum închis la Bușteni')).toBeInTheDocument();
    expect(screen.queryByText('Zăpadă veche')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: ro.list.expired }));
    expect(await screen.findByText('Zăpadă veche')).toBeInTheDocument();
    expect(screen.queryByText('Drum închis la Bușteni')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expiră acum/ })).not.toBeInTheDocument();
  });

  it('caută după titlu, fără diacritice', async () => {
    api();
    mount();
    await screen.findByText('Drum închis la Bușteni');
    await userEvent.type(screen.getByLabelText(ro.list.searchLabel), 'busteni');
    expect(screen.getByText('Drum închis la Bușteni')).toBeInTheDocument();
    expect(screen.queryByText('Lucrări programate')).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(ro.list.searchLabel));
    await userEvent.type(screen.getByLabelText(ro.list.searchLabel), 'zzz');
    expect(screen.getByText(ro.list.noMatch)).toBeInTheDocument();
  });

  it('„Expiră acum” cere confirmare și apoi apelează API-ul', async () => {
    api();
    const expire: string[] = [];
    server.use(
      http.post(`${API_URL}/api/v1/admin/alerts/a1/expire`, () => {
        expire.push('a1');
        return HttpResponse.json(ACTIVE);
      }),
    );
    const props = mount();
    await userEvent.click(
      await screen.findByRole('button', {
        name: ro.list.expireFor.replace('{title}', ACTIVE.title.ro),
      }),
    );
    expect(expire).toHaveLength(0);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: ro.expire.confirm }));
    await waitFor(() => expect(props.onExpired).toHaveBeenCalled());
    expect(expire).toEqual(['a1']);
  });

  it('renunțarea nu expiră nimic', async () => {
    api();
    const expire = vi.fn();
    server.use(
      http.post(`${API_URL}/api/v1/admin/alerts/a1/expire`, () => {
        expire();
        return HttpResponse.json(ACTIVE);
      }),
    );
    mount();
    await userEvent.click(
      await screen.findByRole('button', {
        name: ro.list.expireFor.replace('{title}', ACTIVE.title.ro),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: ro.expire.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(expire).not.toHaveBeenCalled();
  });

  it('o eroare la expirare se afișează, fără succes fals', async () => {
    api();
    server.use(
      http.post(`${API_URL}/api/v1/admin/alerts/a1/expire`, () =>
        HttpResponse.json(
          { error: { code: 'forbidden', message: 'no', details: {} } },
          { status: 403 },
        ),
      ),
    );
    const props = mount();
    await userEvent.click(
      await screen.findByRole('button', {
        name: ro.list.expireFor.replace('{title}', ACTIVE.title.ro),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: ro.expire.confirm }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(ro.expire.failed);
    expect(props.onExpired).not.toHaveBeenCalled();
  });

  it('eroarea de încărcare se afișează cu „Încearcă din nou”', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/alerts`, () =>
        HttpResponse.json({ error: { code: 'x', message: 'x', details: {} } }, { status: 403 }),
      ),
    );
    mount();
    expect(await screen.findByText(ro.list.loadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ro.retry })).toBeInTheDocument();
  });
});

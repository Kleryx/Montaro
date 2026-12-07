import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import account from '../../../../../../packages/i18n/locales/ro/account.json';
import copy from '../../../../../../packages/i18n/locales/ro/account-data.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AccountData } from '../AccountData';

vi.mock('@/i18n/navigation', () => import('../../auth/__tests__/navigation-mock'));

// Radix Checkbox measures itself; jsdom has no ResizeObserver.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const url = (path: string) => `${API_URL}/api/v1${path}`;
const apiError = (code: string) => ({ error: { code, message: code, details: {} } });

const ME = {
  id: 'u1',
  email: 'ana@exemplu.ro',
  email_verified: true,
  display_name: 'Ana Pop',
  locale: 'ro',
  roles: [],
  created_at: '2026-01-01T00:00:00Z',
  deletion_scheduled_at: null,
  totp_enabled: false,
};

function signedIn(me: Record<string, unknown> = ME) {
  server.use(http.get(url('/auth/me'), () => HttpResponse.json(me)));
}

function exportItem(over: Record<string, unknown> = {}) {
  return {
    id: 'e1',
    status: 'ready',
    created_at: '2026-12-01T10:00:00Z',
    expires_at: '2026-12-08T10:00:00Z',
    download_url: 'https://files.exemplu.ro/e1.zip',
    ...over,
  };
}

function listExports(items: unknown[]) {
  server.use(http.get(url('/me/exports'), () => HttpResponse.json({ items })));
}

function renderPage() {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale="ro"
        messages={{ common, account, 'account-data': copy }}
        timeZone="Europe/Bucharest"
      >
        <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
      </NextIntlClientProvider>
    );
  }
  return render(<AccountData />, { wrapper: Wrapper });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('exportul datelor', () => {
  it('arată lista cu stări și „Descarcă” doar pentru exporturile gata', async () => {
    signedIn();
    listExports([
      exportItem(),
      exportItem({
        id: 'e2',
        status: 'queued',
        created_at: '2026-11-20T10:00:00Z',
        download_url: null,
      }),
      exportItem({
        id: 'e3',
        status: 'failed',
        created_at: '2026-11-10T10:00:00Z',
        download_url: null,
      }),
      exportItem({
        id: 'e4',
        status: 'expired',
        created_at: '2026-11-01T10:00:00Z',
        download_url: null,
      }),
    ]);
    renderPage();
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(
      within(items.at(0) as HTMLElement).getByText(copy.export.status.ready),
    ).toBeInTheDocument();
    expect(
      within(items.at(1) as HTMLElement).getByText(copy.export.status.queued),
    ).toBeInTheDocument();
    expect(
      within(items.at(2) as HTMLElement).getByText(copy.export.status.failed),
    ).toBeInTheDocument();
    expect(
      within(items.at(3) as HTMLElement).getByText(copy.export.status.expired),
    ).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://files.exemplu.ro/e1.zip');
  });

  it('cere arhiva și dezactivează butonul până la ora următoarei cereri', async () => {
    signedIn();
    let items: unknown[] = [];
    let posts = 0;
    server.use(
      http.get(url('/me/exports'), () => HttpResponse.json({ items })),
      http.post(url('/me/export'), () => {
        posts += 1;
        items = [
          exportItem({
            id: 'n1',
            status: 'queued',
            created_at: new Date().toISOString(),
            download_url: null,
          }),
        ];
        return HttpResponse.json({ export_id: 'n1', status: 'queued' }, { status: 202 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const button = await screen.findByRole('button', { name: copy.export.request });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(await screen.findByText(copy.export.requested)).toBeInTheDocument();
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByText(/Poți cere o arhivă nouă după/)).toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('se reactivează după 24 h (ceas fals)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-02T09:00:00Z'));
    signedIn();
    // Requested 23 h ago: one more hour to wait.
    listExports([exportItem({ created_at: '2026-12-01T10:00:00Z' })]);
    renderPage();
    const button = await screen.findByRole('button', { name: copy.export.request });
    await waitFor(() =>
      expect(screen.getByText(/Poți cere o arhivă nouă după/)).toBeInTheDocument(),
    );
    expect(button).toBeDisabled();
    // 12:00 in Bucharest (UTC+2) is 10:00 UTC, the moment the 24 h are over.
    expect(screen.getByText(/2 dec\. 2026, 12:00/)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(59 * 60 * 1000);
    });
    expect(button).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    });
    expect(button).toBeEnabled();
    expect(screen.queryByText(/Poți cere o arhivă nouă după/)).not.toBeInTheDocument();
  });

  it('arată eroarea 429 și păstrează cererea blocată', async () => {
    signedIn();
    listExports([]);
    server.use(
      http.post(url('/me/export'), () =>
        HttpResponse.json(apiError('export_rate_limited'), { status: 429 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    const button = await screen.findByRole('button', { name: copy.export.request });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors.export_rate_limited);
    expect(screen.queryByText(copy.export.requested)).not.toBeInTheDocument();
  });

  it('reîmprospătează lista cât timp un export e în lucru', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-02T09:00:00Z'));
    signedIn();
    let calls = 0;
    server.use(
      http.get(url('/me/exports'), () => {
        calls += 1;
        return HttpResponse.json({
          items: [
            calls < 3
              ? exportItem({ status: 'running', download_url: null })
              : exportItem({ status: 'ready' }),
          ],
        });
      }),
    );
    renderPage();
    expect(await screen.findByText(copy.export.status.running)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_500);
    });
    expect(calls).toBe(2);
    expect(screen.getByText(copy.export.status.running)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_500);
    });
    expect(await screen.findByText(copy.export.status.ready)).toBeInTheDocument();
    expect(calls).toBe(3);
    // Nothing is in progress any more: polling stops.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(calls).toBe(3);
  });

  it('arată eroarea când lista nu se încarcă', async () => {
    signedIn();
    server.use(
      http.get(url('/me/exports'), () => HttpResponse.json(apiError('boom'), { status: 400 })),
    );
    renderPage();
    expect(await screen.findByText(copy.export.loadError)).toBeInTheDocument();
  });
});

describe('ștergerea contului', () => {
  async function openDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: copy.delete.open }));
    return screen.findByRole('dialog');
  }

  it('cere parola și bifa, apoi programează ștergerea', async () => {
    signedIn();
    listExports([]);
    let body: unknown;
    server.use(
      http.delete(url('/me'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { scheduled_deletion_at: '2027-01-06T10:00:00Z' },
          { status: 202 },
        );
      }),
    );
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText(copy.delete.explanation)).toBeInTheDocument();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: copy.delete.submit }));
    expect(within(dialog).getByText(copy.delete.validation.password_required)).toBeInTheDocument();
    expect(
      within(dialog).getByText(copy.delete.validation.acknowledge_required),
    ).toBeInTheDocument();
    expect(body).toBeUndefined();

    await user.type(within(dialog).getByLabelText(copy.delete.password), 'parola-mea-lunga');
    await user.click(within(dialog).getByRole('checkbox', { name: copy.delete.acknowledge }));
    await user.click(within(dialog).getByRole('button', { name: copy.delete.submit }));

    expect(await screen.findByText(copy.delete.scheduledTitle)).toBeInTheDocument();
    expect(body).toEqual({ password: 'parola-mea-lunga' });
    expect(screen.getByText(/6 ianuarie 2027/)).toBeInTheDocument();
    expect(screen.getByText(copy.delete.scheduledSignedOut)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('arată mesajul pentru parolă greșită și lasă dialogul deschis', async () => {
    signedIn();
    listExports([]);
    server.use(
      http.delete(url('/me'), () =>
        HttpResponse.json(apiError('invalid_credentials'), { status: 401 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText(copy.delete.password), 'gresita-gresita');
    await user.click(within(dialog).getByRole('checkbox', { name: copy.delete.acknowledge }));
    await user.click(within(dialog).getByRole('button', { name: copy.delete.submit }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      copy.errors.invalid_credentials,
    );
    expect(screen.queryByText(copy.delete.scheduledTitle)).not.toBeInTheDocument();
  });

  it('arată 409 când ștergerea e deja programată', async () => {
    signedIn();
    listExports([]);
    server.use(
      http.delete(url('/me'), () =>
        HttpResponse.json(apiError('deletion_already_scheduled'), { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText(copy.delete.password), 'parola-mea-lunga');
    await user.click(within(dialog).getByRole('checkbox', { name: copy.delete.acknowledge }));
    await user.click(within(dialog).getByRole('button', { name: copy.delete.submit }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      copy.errors.deletion_already_scheduled,
    );
  });

  it('pentru conturile fără parolă cere adresa de e-mail', async () => {
    signedIn({ ...ME, has_password: false });
    listExports([]);
    let body: unknown;
    server.use(
      http.delete(url('/me'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { scheduled_deletion_at: '2027-01-06T10:00:00Z' },
          { status: 202 },
        );
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const dialog = await openDialog(user);
    expect(within(dialog).queryByLabelText(copy.delete.password)).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(copy.delete.confirmEmail), 'ana@exemplu.ro');
    await user.click(within(dialog).getByRole('checkbox', { name: copy.delete.acknowledge }));
    await user.click(within(dialog).getByRole('button', { name: copy.delete.submit }));
    expect(await screen.findByText(copy.delete.scheduledTitle)).toBeInTheDocument();
    expect(body).toEqual({ confirm_email: 'ana@exemplu.ro' });
  });
});

describe('ștergere programată', () => {
  it('arată data și anularea funcționează', async () => {
    let scheduled: string | null = '2027-01-06T10:00:00Z';
    server.use(
      http.get(url('/auth/me'), () =>
        HttpResponse.json({ ...ME, deletion_scheduled_at: scheduled }),
      ),
      http.post(url('/me/cancel-deletion'), () => {
        scheduled = null;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    listExports([]);
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText(copy.delete.scheduledTitle)).toBeInTheDocument();
    expect(screen.getByText(/6 ianuarie 2027/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.delete.open })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.delete.undo }));
    expect(await screen.findByText(copy.delete.undone)).toBeInTheDocument();
    expect(screen.queryByText(copy.delete.scheduledTitle)).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: copy.delete.open })).toBeInTheDocument();
  });

  it('arată eroarea când anularea eșuează', async () => {
    signedIn({ ...ME, deletion_scheduled_at: '2027-01-06T10:00:00Z' });
    listExports([]);
    server.use(
      http.post(url('/me/cancel-deletion'), () =>
        HttpResponse.json(apiError('boom'), { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: copy.delete.undo }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errors.generic);
    expect(screen.getByText(copy.delete.scheduledTitle)).toBeInTheDocument();
  });
});

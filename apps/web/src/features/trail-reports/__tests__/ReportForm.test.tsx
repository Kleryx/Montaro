import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { ReportForm } from '../ReportForm';

vi.mock('@/i18n/navigation', () => ({
  Link: () => null,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/trasee/test',
}));

const SLUG = 'poiana-cabana-exemplu';
const URL_REPORTS = `${API_URL}/api/v1/trails/${SLUG}/reports`;
const URL_PHOTOS = `${API_URL}/api/v1/photos/uploads`;

function created(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rep-1',
    author: { id: 'me', display_name: 'Eu' },
    hiked_on: '2026-12-05',
    conditions: ['snow'],
    text: null,
    photos_count: 0,
    freshness: 'recent',
    created_at: '2026-12-06T08:00:00Z',
    ...overrides,
  };
}

function renderForm(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <ReportForm slug={SLUG} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Trimite raportul' }));
const date = () => screen.getByLabelText('Data turei');

beforeEach(() => {
  // Only `Date` is faked, so timers, MSW and user-event keep working.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T10:00:00') });
});
afterEach(() => vi.useRealTimers());

describe('ReportForm', () => {
  it('limitează data între azi−30 de zile și azi', () => {
    renderForm();
    expect(date()).toHaveAttribute('min', '2026-11-08');
    expect(date()).toHaveAttribute('max', '2026-12-08');
  });

  it('nu trimite fără dată și fără condiții și arată erorile', async () => {
    let calls = 0;
    server.use(
      http.post(URL_REPORTS, () => {
        calls += 1;
        return HttpResponse.json(created(), { status: 201 });
      }),
    );
    renderForm();
    await submit();
    expect(await screen.findByText('Alege data turei.')).toBeVisible();
    expect(screen.getByText('Alege cel puțin o condiție.')).toBeVisible();
    expect(date()).toHaveAttribute('aria-invalid', 'true');
    expect(calls).toBe(0);
  });

  it.each([
    ['2026-12-09', 'Data turei nu poate fi în viitor.'],
    ['2026-11-07', 'Data turei poate fi cel mult din ultimele 30 de zile.'],
  ])('respinge data %s', async (value, message) => {
    renderForm();
    await userEvent.click(screen.getByRole('checkbox', { name: /Zăpadă/ }));
    await userEvent.type(date(), value);
    await submit();
    expect(await screen.findByText(message)).toBeVisible();
  });

  it('respinge mai mult de 6 condiții', async () => {
    renderForm();
    await userEvent.type(date(), '2026-12-05');
    for (const name of [
      'Zăpadă',
      'Gheață',
      'Noroi',
      'Copaci căzuți',
      'Marcaj deteriorat',
      'Izvor uscat',
      'Ape mari',
    ]) {
      await userEvent.click(screen.getByRole('checkbox', { name: new RegExp(name) }));
    }
    await submit();
    expect(await screen.findByText('Poți alege cel mult 6 condiții.')).toBeVisible();
  });

  it('respinge un text de peste 1000 de caractere', async () => {
    renderForm();
    await userEvent.type(date(), '2026-12-05');
    await userEvent.click(screen.getByRole('checkbox', { name: /Zăpadă/ }));
    await userEvent.click(screen.getByLabelText(/Detalii/));
    await userEvent.paste('a'.repeat(1001));
    await submit();
    expect(await screen.findByText('Textul poate avea cel mult 1.000 de caractere.')).toBeVisible();
  });

  it('trimite datele, apoi oferă încărcarea fotografiilor cu ținta raportului', async () => {
    const bodies: unknown[] = [];
    const uploads: unknown[] = [];
    server.use(
      http.post(URL_REPORTS, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(created(), { status: 201 });
      }),
      http.post(URL_PHOTOS, async ({ request }) => {
        uploads.push(await request.json());
        return HttpResponse.json(
          {
            upload_id: 'up-1',
            upload_url: 'https://s3.montaro.test/k',
            expires_at: '2026-12-08T12:00:00Z',
          },
          { status: 201 },
        );
      }),
    );
    // The upload to storage is stubbed; this test only checks the target of the request.
    class FakeXhr {
      upload = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 200;
      open() {}
      setRequestHeader() {}
      send() {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    server.use(
      http.post(`${API_URL}/api/v1/photos/uploads/:id/complete`, () =>
        HttpResponse.json({ photo_id: 'p1', status: 'processing' }, { status: 202 }),
      ),
    );

    renderForm();
    await userEvent.type(date(), '2026-12-05');
    await userEvent.click(screen.getByRole('checkbox', { name: /Zăpadă/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Marcaj deteriorat/ }));
    await userEvent.click(screen.getByLabelText(/Detalii/));
    await userEvent.paste('  Troian pe creastă.  ');
    await submit();

    expect(await screen.findByText(/Raportul a fost trimis/)).toBeVisible();
    expect(bodies).toEqual([
      {
        hiked_on: '2026-12-05',
        conditions: ['snow', 'damaged_marking'],
        text: 'Troian pe creastă.',
      },
    ]);

    const file = new File(['x'], 'creasta.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByLabelText('Alege fotografii'), file);
    await userEvent.click(screen.getByRole('button', { name: 'Încarcă' }));
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]).toMatchObject({ target: { type: 'report', id: 'rep-1' } });
    vi.unstubAllGlobals();
  });

  it.each([
    [403, 'email_not_verified', 'Adresa ta de e-mail nu e verificată încă.'],
    [429, 'rate_limited', 'Ai atins limita de 5 rapoarte pe zi. Încearcă din nou mâine.'],
    [
      422,
      'validation_error',
      'Datele raportului nu sunt valide. Verifică data, condițiile și textul.',
    ],
    [401, 'unauthorized', 'Sesiunea a expirat. Intră din nou în cont.'],
  ])('eroarea %s se arată și nu apare un succes fals', async (status, code, message) => {
    server.use(
      http.post(URL_REPORTS, () =>
        HttpResponse.json({ error: { code, message: code, details: {} } }, { status }),
      ),
    );
    renderForm();
    await userEvent.type(date(), '2026-12-05');
    await userEvent.click(screen.getByRole('checkbox', { name: /Zăpadă/ }));
    await submit();
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.queryByText(/Raportul a fost trimis/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Alege fotografii')).not.toBeInTheDocument();
  });

  it('formularul apare și în engleză', () => {
    renderForm('en');
    expect(screen.getByLabelText('Tour date')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: /Snow/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send report' })).toBeVisible();
  });
});

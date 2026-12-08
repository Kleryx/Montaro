import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/admin-moderation.json';
import ro from '../../../../../../packages/i18n/locales/ro/admin-moderation.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { FlagButton } from '../FlagButton';

const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/trails/bucegi-cabana-exemplu',
  useRouter: () => ({ push }),
}));

const TARGET = { type: 'review', id: '6f1c1f0e-5c1e-4a53-9a0e-0c5d5b1a2e11' } as const;
const SESSION = { id: 'u1', display_name: 'Ana', locale: 'ro' };

function signedIn() {
  server.use(http.get(`${API_URL}/api/v1/auth/me`, () => HttpResponse.json(SESSION)));
}
function anonymous() {
  server.use(
    http.get(`${API_URL}/api/v1/auth/me`, () =>
      HttpResponse.json(
        { error: { code: 'unauthorized', message: 'No.', details: {} } },
        { status: 401 },
      ),
    ),
  );
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ 'admin-moderation': locale === 'ro' ? ro : en }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <FlagButton target={TARGET} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function openDialog(user: ReturnType<typeof userEvent.setup>, name = 'Semnalează') {
  const button = await screen.findByRole('button', { name: /Semnalează|Report/ });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  return screen.findByRole('dialog', { name });
}

beforeEach(() => push.mockClear());

describe('FlagButton', () => {
  it('trimite motivul și textul, apoi arată confirmarea', async () => {
    signedIn();
    let body: unknown = null;
    server.use(
      http.post(`${API_URL}/api/v1/flags`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'f1' }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    show();
    await openDialog(user, 'Semnalează conținutul');
    await user.click(screen.getByRole('radio', { name: 'Locație greșită' }));
    await user.type(screen.getByLabelText('Detalii (opțional)'), ' Punctul e pe alt versant. ');
    await user.click(screen.getByRole('button', { name: 'Trimite semnalarea' }));

    expect(await screen.findByText('Mulțumim, verificăm.')).toBeInTheDocument();
    expect(body).toEqual({
      target: TARGET,
      reason: 'wrong_location',
      text: 'Punctul e pe alt versant.',
    });
  });

  it('nu trimite nimic fără motiv', async () => {
    signedIn();
    const sent = vi.fn();
    server.use(
      http.post(`${API_URL}/api/v1/flags`, () => {
        sent();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    show();
    await openDialog(user, 'Semnalează conținutul');
    await user.click(screen.getByRole('button', { name: 'Trimite semnalarea' }));
    expect(await screen.findByText('Alege un motiv.')).toBeInTheDocument();
    expect(sent).not.toHaveBeenCalled();
  });

  it('409 arată „Ai semnalat deja acest conținut.”', async () => {
    signedIn();
    server.use(
      http.post(`${API_URL}/api/v1/flags`, () =>
        HttpResponse.json(
          { error: { code: 'already_flagged', message: 'Already.', details: {} } },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    show();
    await openDialog(user, 'Semnalează conținutul');
    await user.click(screen.getByRole('radio', { name: 'Spam' }));
    await user.click(screen.getByRole('button', { name: 'Trimite semnalarea' }));
    expect(await screen.findByText('Ai semnalat deja acest conținut.')).toBeInTheDocument();
    expect(screen.queryByText('Mulțumim, verificăm.')).not.toBeInTheDocument();
  });

  it('o eroare a serverului nu arată succes', async () => {
    signedIn();
    server.use(
      http.post(`${API_URL}/api/v1/flags`, () =>
        HttpResponse.json(
          { error: { code: 'internal_error', message: 'Boom.', details: {} } },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    show();
    await openDialog(user, 'Semnalează conținutul');
    await user.click(screen.getByRole('radio', { name: 'Ofensator' }));
    await user.click(screen.getByRole('button', { name: 'Trimite semnalarea' }));
    expect(
      await screen.findByText('Nu am putut trimite semnalarea. Încearcă din nou.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Mulțumim, verificăm.')).not.toBeInTheDocument();
  });

  it('utilizatorul anonim e trimis la autentificare, fără dialog', async () => {
    anonymous();
    const user = userEvent.setup();
    show();
    const button = await screen.findByRole('button', { name: /Semnalează/ });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(push).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent('/trails/bucegi-cabana-exemplu')}`,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('un 401 la trimitere duce la autentificare', async () => {
    signedIn();
    server.use(
      http.post(`${API_URL}/api/v1/flags`, () =>
        HttpResponse.json(
          { error: { code: 'unauthorized', message: 'No.', details: {} } },
          { status: 401 },
        ),
      ),
    );
    const user = userEvent.setup();
    show();
    await openDialog(user, 'Semnalează conținutul');
    await user.click(screen.getByRole('radio', { name: 'Spam' }));
    await user.click(screen.getByRole('button', { name: 'Trimite semnalarea' }));
    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  it('textele merg și în engleză', async () => {
    signedIn();
    const user = userEvent.setup();
    show('en');
    await openDialog(user, 'Report this content');
    expect(screen.getByRole('radio', { name: 'Dangerous advice' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send report' })).toBeInTheDocument();
  });
});

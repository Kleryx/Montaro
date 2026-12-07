import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import account2fa from '../../../../../../packages/i18n/locales/ro/account-2fa.json';
import account2faEn from '../../../../../../packages/i18n/locales/en/account-2fa.json';
import auth from '../../../../../../packages/i18n/locales/ro/auth.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { LoginForm } from '../../auth/LoginForm';
import { replace } from '../../auth/__tests__/navigation-mock';
import { TwoFactorPage } from '../TwoFactorPage';

vi.mock('@/i18n/navigation', async () => await import('../../auth/__tests__/navigation-mock'));

const api = (path: string) => `${API_URL}/api/v1${path}`;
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
const SETUP = {
  secret: 'KBIH54XCV43ITQOLBD7LDGLYTBUG3RBE',
  otpauth_url:
    'otpauth://totp/Montaro%3Aana%40exemplu.ro?secret=KBIH54XCV43ITQOLBD7LDGLYTBUG3RBE&issuer=Montaro&algorithm=SHA1&digits=6&period=30',
};
const CODES = ['aaaa-bbbb-cccc', 'dddd-eeee-ffff', 'gggg-hhhh-jjjj'];

function apiError(code: string, status: number) {
  return HttpResponse.json({ error: { code, message: code, details: {} } }, { status });
}

function show(ui: ReactElement) {
  return render(
    <NextIntlClientProvider
      locale="ro"
      messages={{ common, auth, 'account-2fa': account2fa }}
      timeZone="Europe/Bucharest"
    >
      <QueryClientProvider client={makeQueryClient()}>{ui}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function signedIn(me: Record<string, unknown> = ME) {
  server.use(http.get(api('/auth/me'), () => HttpResponse.json(me)));
}

const t = account2fa;

beforeEach(() => replace.mockClear());

describe('translations', () => {
  it('have the same keys in Romanian and English', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) =>
        typeof inner === 'object' && inner !== null
          ? keys(inner, `${prefix}${key}.`)
          : [`${prefix}${key}`],
      );
    expect(keys(account2faEn).sort()).toEqual(keys(account2fa).sort());
  });
});

describe('activarea', () => {
  async function startSetup() {
    signedIn();
    server.use(http.post(api('/me/2fa/setup'), () => HttpResponse.json(SETUP)));
    const user = userEvent.setup();
    show(<TwoFactorPage />);
    await user.click(await screen.findByRole('button', { name: t.setup.start }));
    return user;
  }

  it('arată codul QR și cheia, apoi cere codul', async () => {
    await startSetup();
    expect(await screen.findByRole('img', { name: t.setup.qrLabel })).toBeInTheDocument();
    expect(screen.getByTestId('totp-secret')).toHaveTextContent(SETUP.secret);
    expect(screen.getByLabelText(t.setup.codeLabel)).toBeInTheDocument();
  });

  it('un cod greșit arată eroarea și nu activează', async () => {
    const user = await startSetup();
    server.use(http.post(api('/me/2fa/enable'), () => apiError('invalid_code', 400)));
    await user.type(await screen.findByLabelText(t.setup.codeLabel), '000000');
    await user.click(screen.getByRole('button', { name: t.setup.confirm }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.invalid_code);
    expect(screen.queryByText(t.recovery.title)).not.toBeInTheDocument();
  });

  it('nu trimite un cod care nu are 6 cifre', async () => {
    const user = await startSetup();
    const post = vi.fn();
    server.use(http.post(api('/me/2fa/enable'), post));
    await user.type(await screen.findByLabelText(t.setup.codeLabel), '12ab');
    await user.click(screen.getByRole('button', { name: t.setup.confirm }));
    expect(await screen.findByText(t.validation.code_format)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('cheia lipsă din configurare e o eroare explicită, nu un succes', async () => {
    signedIn();
    server.use(http.post(api('/me/2fa/setup'), () => apiError('provider_not_configured', 503)));
    const user = userEvent.setup();
    show(<TwoFactorPage />);
    await user.click(await screen.findByRole('button', { name: t.setup.start }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.provider_not_configured);
  });

  it('după activare arată cele 10 coduri o dată, cu Copiază și Descarcă', async () => {
    const user = await startSetup();
    let body: unknown;
    server.use(
      http.post(api('/me/2fa/enable'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ recovery_codes: CODES });
      }),
    );
    await user.type(await screen.findByLabelText(t.setup.codeLabel), '123 456');
    await user.click(screen.getByRole('button', { name: t.setup.confirm }));
    const list = await screen.findByRole('list', { name: t.recovery.listLabel });
    expect(body).toEqual({ code: '123456' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(CODES);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: t.recovery.copy }));
    expect(writeText).toHaveBeenCalledWith(CODES.join('\n'));
    expect(await screen.findByRole('status')).toHaveTextContent(t.recovery.copied);

    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((value: Blob | MediaSource) => {
      blob = value as Blob;
      return 'blob:codes';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await user.click(screen.getByRole('button', { name: t.recovery.download }));
    expect(await blob?.text()).toContain(CODES[0]);
    expect(await screen.findByRole('status')).toHaveTextContent(t.recovery.downloaded);
  });

  it('nu spune că s-a copiat când copierea eșuează', async () => {
    const user = await startSetup();
    server.use(
      http.post(api('/me/2fa/enable'), () => HttpResponse.json({ recovery_codes: CODES })),
    );
    await user.type(await screen.findByLabelText(t.setup.codeLabel), '123456');
    await user.click(screen.getByRole('button', { name: t.setup.confirm }));
    await screen.findByRole('list', { name: t.recovery.listLabel });
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: t.recovery.copy }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.recovery.copyError);
    expect(screen.queryByText(t.recovery.copied)).not.toBeInTheDocument();
  });

  it('„Gata” cere bifa că ai salvat codurile', async () => {
    const user = await startSetup();
    server.use(
      http.post(api('/me/2fa/enable'), () => HttpResponse.json({ recovery_codes: CODES })),
    );
    await user.type(await screen.findByLabelText(t.setup.codeLabel), '123456');
    await user.click(screen.getByRole('button', { name: t.setup.confirm }));
    await screen.findByRole('list', { name: t.recovery.listLabel });
    await user.click(screen.getByRole('button', { name: t.recovery.done }));
    expect(screen.getByText(t.recovery.savedRequired)).toBeInTheDocument();
    signedIn({ ...ME, totp_enabled: true });
    await user.click(screen.getByLabelText(t.recovery.saved));
    await user.click(screen.getByRole('button', { name: t.recovery.done }));
    expect(await screen.findByText(t.enabled.title)).toBeInTheDocument();
  });
});

describe('dezactivarea', () => {
  it('trimite parola și codul', async () => {
    signedIn({ ...ME, totp_enabled: true, has_password: true });
    let body: unknown;
    server.use(
      http.post(api('/me/2fa/disable'), async ({ request }) => {
        body = await request.json();
        signedIn({ ...ME, totp_enabled: false });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    show(<TwoFactorPage />);
    await user.type(await screen.findByLabelText(t.disable.password), 'parola-lunga-123');
    await user.type(screen.getByLabelText(t.disable.code), '123456');
    await user.click(screen.getByRole('button', { name: t.disable.submit }));
    expect(await screen.findByText(t.disable.done)).toBeInTheDocument();
    expect(body).toEqual({ password: 'parola-lunga-123', code: '123456' });
    expect(await screen.findByRole('button', { name: t.setup.start })).toBeInTheDocument();
  });

  it('un cont fără parolă confirmă cu adresa de e-mail', async () => {
    signedIn({ ...ME, totp_enabled: true, has_password: false });
    let body: unknown;
    server.use(
      http.post(api('/me/2fa/disable'), async ({ request }) => {
        body = await request.json();
        return apiError('invalid_credentials', 401);
      }),
    );
    const user = userEvent.setup();
    show(<TwoFactorPage />);
    await user.type(await screen.findByLabelText(t.disable.confirmEmail), 'ana@exemplu.ro');
    await user.type(screen.getByLabelText(t.disable.code), 'aaaa-bbbb-cccc');
    await user.click(screen.getByRole('button', { name: t.disable.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.invalid_credentials);
    expect(body).toEqual({ confirm_email: 'ana@exemplu.ro', code: 'aaaa-bbbb-cccc' });
  });

  it('o limită de 429 arată minutele de așteptare', async () => {
    signedIn({ ...ME, totp_enabled: true, has_password: true });
    server.use(http.post(api('/me/2fa/disable'), () => apiError('rate_limited', 429)));
    const user = userEvent.setup();
    show(<TwoFactorPage />);
    await user.type(await screen.findByLabelText(t.disable.password), 'parola-lunga-123');
    await user.type(screen.getByLabelText(t.disable.code), '123456');
    await user.click(screen.getByRole('button', { name: t.disable.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent('15 minute');
  });
});

describe('autentificarea cu al doilea pas', () => {
  async function passwordStep() {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplu.ro');
    await user.type(screen.getByLabelText('Parolă'), 'parola-lunga-123');
    await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
    return user;
  }

  it('parola nu deschide sesiunea: cere codul, apoi intră', async () => {
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ mfa_required: true, mfa_token: 'tok-1' }),
      ),
    );
    let body: unknown;
    server.use(
      http.post(api('/auth/login/mfa'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: { ...ME, totp_enabled: true } });
      }),
    );
    show(<LoginForm />);
    const user = await passwordStep();
    await user.type(await screen.findByLabelText(t.mfa.code), '123456');
    expect(replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: t.mfa.submit }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(body).toEqual({ mfa_token: 'tok-1', code: '123456' });
  });

  it('un cod greșit rămâne pe pas și arată eroarea', async () => {
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ mfa_required: true, mfa_token: 'tok-1' }),
      ),
      http.post(api('/auth/login/mfa'), () => apiError('invalid_code', 401)),
    );
    show(<LoginForm />);
    const user = await passwordStep();
    await user.type(await screen.findByLabelText(t.mfa.code), '000000');
    await user.click(screen.getByRole('button', { name: t.mfa.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.invalid_code);
    expect(replace).not.toHaveBeenCalled();
  });

  it('un token expirat trimite înapoi la parolă', async () => {
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ mfa_required: true, mfa_token: 'tok-1' }),
      ),
      http.post(api('/auth/login/mfa'), () => apiError('invalid_mfa_token', 401)),
    );
    show(<LoginForm />);
    const user = await passwordStep();
    await user.type(await screen.findByLabelText(t.mfa.code), '123456');
    await user.click(screen.getByRole('button', { name: t.mfa.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.mfa.errors.invalid_mfa_token);
    await user.click(screen.getByRole('button', { name: t.mfa.back }));
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
  });
});

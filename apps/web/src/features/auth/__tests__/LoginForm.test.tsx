import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { LoginForm } from '../LoginForm';
import { safeNext } from '../next';
import { apiError, ME, renderAuth, url } from './helpers';
import { replace } from './navigation-mock';

vi.mock('@/i18n/navigation', async () => await import('./navigation-mock'));

async function fill(email = 'ana@exemplu.ro', password = 'parola-lunga-123') {
  const user = userEvent.setup();
  if (email) await user.type(screen.getByLabelText('E-mail'), email);
  if (password) await user.type(screen.getByLabelText('Parolă'), password);
  await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
  return user;
}

beforeEach(() => replace.mockClear());

describe('LoginForm', () => {
  it('validates locally and links the errors to their fields', async () => {
    renderAuth(<LoginForm />);
    await fill('', '');
    const email = screen.getByLabelText('E-mail');
    expect(email).toBeInvalid();
    expect(email).toHaveAccessibleDescription('Scrie adresa de e-mail.');
    expect(screen.getByLabelText('Parolă')).toHaveAccessibleDescription('Scrie parola.');
  });

  it('rejects a malformed e-mail without calling the API', async () => {
    renderAuth(<LoginForm />);
    await fill('nu-e-email', 'x');
    expect(screen.getByText('Adresa de e-mail nu pare corectă.')).toBeInTheDocument();
  });

  it('shows the same message for any invalid credentials', async () => {
    server.use(
      http.post(url('/login'), () =>
        HttpResponse.json(apiError('invalid_credentials', 401), { status: 401 }),
      ),
    );
    renderAuth(<LoginForm />);
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'E-mailul sau parola nu sunt corecte.',
    );
    expect(replace).not.toHaveBeenCalled();
  });

  it('offers to resend the e-mail when it is not verified', async () => {
    let resent: unknown;
    server.use(
      http.post(url('/login'), () =>
        HttpResponse.json(apiError('email_not_verified', 403), { status: 403 }),
      ),
      http.post(url('/resend-verification'), async ({ request }) => {
        resent = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderAuth(<LoginForm />);
    const user = await fill();
    await user.click(await screen.findByRole('button', { name: 'Retrimite e-mailul' }));
    await waitFor(() => expect(resent).toEqual({ email: 'ana@exemplu.ro' }));
    expect(await screen.findByText(/i-am trimis un e-mail nou/)).toBeInTheDocument();
  });

  it('tells how long to wait when rate limited', async () => {
    server.use(
      http.post(url('/login'), () =>
        HttpResponse.json(apiError('rate_limited', 429, { retry_after: 600 }), { status: 429 }),
      ),
    );
    renderAuth(<LoginForm />);
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Prea multe încercări. Încearcă din nou peste 10 minute.',
    );
  });

  it('shows the end date of a suspension', async () => {
    server.use(
      http.post(url('/login'), () =>
        HttpResponse.json(apiError('account_banned', 403, { until: '2026-03-05T10:00:00Z' }), {
          status: 403,
        }),
      ),
    );
    renderAuth(<LoginForm />);
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Contul e suspendat până la .*2026/);
  });

  it('logs in and goes to `next`', async () => {
    server.use(http.post(url('/login'), () => HttpResponse.json({ user: ME })));
    renderAuth(<LoginForm next="/plan" />);
    await fill();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/plan'));
  });

  it('ignores an absolute `next`', async () => {
    server.use(http.post(url('/login'), () => HttpResponse.json({ user: ME })));
    renderAuth(<LoginForm next="https://evil.example/x" />);
    await fill();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('explains an OAuth failure sent back by the API', () => {
    renderAuth(<LoginForm oauthError="oauth_state_invalid" />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Autentificarea a expirat/);
  });

  it('links the social buttons to the API with next and terms version', () => {
    renderAuth(<LoginForm next="/plan" />);
    const google = screen.getByRole('link', { name: 'Continuă cu Google' });
    const href = new URL(google.getAttribute('href') ?? '');
    expect(href.pathname).toBe('/api/v1/auth/oauth/google/start');
    expect(href.searchParams.get('next')).toBe('/plan');
    expect(href.searchParams.get('terms_version')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continuă cu Apple' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Termenii' })).toHaveAttribute('href', '/legal/terms');
    expect(screen.getByRole('link', { name: 'Politica de confidențialitate' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
  });
});

describe('safeNext', () => {
  it.each([
    ['/plan', '/plan'],
    ['/trails/omu?x=1', '/trails/omu?x=1'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['javascript:alert(1)', '/'],
    ['plan', '/'],
    ['/a\nb', '/'],
    ['', '/'],
    [null, '/'],
    [undefined, '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});

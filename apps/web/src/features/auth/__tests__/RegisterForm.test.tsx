import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { RegisterForm } from '../RegisterForm';
import { apiError, renderAuth, url } from './helpers';

vi.mock('@/i18n/navigation', async () => await import('./navigation-mock'));

async function fill(
  over: { name?: string; email?: string; password?: string; terms?: boolean } = {},
) {
  const user = userEvent.setup();
  const {
    name = 'Ana Pop',
    email = 'ana@exemplu.ro',
    password = 'parola-lunga-123',
    terms = true,
  } = over;
  if (name) await user.type(screen.getByLabelText('Nume afișat'), name);
  if (email) await user.type(screen.getByLabelText('E-mail'), email);
  if (password) await user.type(screen.getByLabelText('Parolă'), password);
  if (terms) await user.click(screen.getByRole('checkbox'));
  await user.click(screen.getByRole('button', { name: 'Creează contul' }));
  return user;
}

describe('RegisterForm', () => {
  it('applies the contract rules locally', async () => {
    renderAuth(<RegisterForm />);
    await fill({ name: 'A', password: 'scurta', terms: false });
    expect(screen.getByLabelText('Nume afișat')).toHaveAccessibleDescription(
      'Numele trebuie să aibă între 2 și 50 de caractere.',
    );
    expect(screen.getByLabelText('Parolă')).toHaveAccessibleDescription(
      expect.stringContaining('între 10 și 128 de caractere'),
    );
    expect(screen.getByRole('checkbox')).toBeInvalid();
    expect(screen.getByText(/trebuie să accepți Termenii/)).toBeInTheDocument();
  });

  it('rejects a password longer than 128 characters', async () => {
    renderAuth(<RegisterForm />);
    await fill({ password: 'a'.repeat(129) });
    expect(screen.getByText(/între 10 și 128 de caractere\./)).toBeInTheDocument();
  });

  it('sends the contract payload and shows the check-your-email screen', async () => {
    let body: unknown;
    server.use(
      http.post(url('/register'), async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    renderAuth(<RegisterForm />);
    await fill();
    expect(
      await screen.findByRole('heading', { name: 'Verifică-ți e-mailul' }),
    ).toBeInTheDocument();
    expect(body).toEqual({
      email: 'ana@exemplu.ro',
      password: 'parola-lunga-123',
      display_name: 'Ana Pop',
      locale: 'ro',
      accepted_terms_version: expect.any(String),
    });
    // "Resend" only becomes active after 60 seconds.
    expect(
      screen.getByRole('button', { name: /Retrimite e-mailul \(peste 60 s\)/ }),
    ).toBeDisabled();
  });

  it('shows the API error instead of a false success', async () => {
    server.use(
      http.post(url('/register'), () =>
        HttpResponse.json(apiError('weak_password', 422), { status: 422 }),
      ),
    );
    renderAuth(<RegisterForm />);
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(/prea slabă/);
    await waitFor(() => expect(screen.queryByText('Verifică-ți e-mailul')).not.toBeInTheDocument());
  });

  it('works in English and sends the locale', async () => {
    let body: { locale?: string } = {};
    server.use(
      http.post(url('/register'), async ({ request }) => {
        body = (await request.json()) as { locale?: string };
        return new HttpResponse(null, { status: 202 });
      }),
    );
    renderAuth(<RegisterForm />, 'en');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Display name'), 'Ana Pop');
    await user.type(screen.getByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-password-123');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(body.locale).toBe('en');
  });
});

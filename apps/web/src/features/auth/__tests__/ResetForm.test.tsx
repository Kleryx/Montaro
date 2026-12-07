import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { ResetForm } from '../ResetForm';
import { apiError, renderAuth, url } from './helpers';
import { replace } from './navigation-mock';

vi.mock('@/i18n/navigation', async () => await import('./navigation-mock'));

beforeEach(() => replace.mockClear());

async function submit(password: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Parolă nouă'), password);
  await user.click(screen.getByRole('button', { name: 'Schimbă parola' }));
  return user;
}

describe('ResetForm', () => {
  it('without a token asks for a new link', () => {
    renderAuth(<ResetForm token={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Linkul nu e valid');
    expect(screen.getByRole('link', { name: 'Cere un link nou' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('validates the password length locally', async () => {
    renderAuth(<ResetForm token="t" />);
    await submit('scurta');
    expect(screen.getByLabelText('Parolă nouă')).toBeInvalid();
  });

  it('sends token and password, then offers the login', async () => {
    let body: unknown;
    server.use(
      http.post(url('/password/reset'), async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderAuth(<ResetForm token="tok-1" />);
    const user = await submit('parola-lunga-123');
    expect(
      await screen.findByRole('heading', { name: 'Parola a fost schimbată' }),
    ).toBeInTheDocument();
    expect(body).toEqual({ token: 'tok-1', password: 'parola-lunga-123' });
    await user.click(screen.getByRole('button', { name: 'Intră în cont' }));
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it.each([
    ['token_expired', 410, /Linkul a expirat/],
    ['invalid_token', 400, /Linkul nu e valid/],
    ['weak_password', 422, /prea slabă/],
  ])('shows %s', async (code, status, text) => {
    server.use(
      http.post(url('/password/reset'), () =>
        HttpResponse.json(apiError(code, status), { status }),
      ),
    );
    renderAuth(<ResetForm token="tok" />);
    await submit('parola-lunga-123');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    await waitFor(() => expect(replace).not.toHaveBeenCalled());
  });
});

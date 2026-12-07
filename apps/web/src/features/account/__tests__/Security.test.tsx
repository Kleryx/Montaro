import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { SecurityPage } from '../SecurityPage';
import { account, apiError, ME, renderAccount, signedIn, url } from './helpers';

vi.mock('@/i18n/navigation', () => import('../../auth/__tests__/navigation-mock'));

const SESSIONS = {
  items: [
    {
      id: 's1',
      created_at: '2026-11-01T08:00:00Z',
      last_seen_at: '2026-12-01T08:00:00Z',
      user_agent: 'Firefox pe Linux',
      current: true,
    },
    {
      id: 's2',
      created_at: '2026-10-01T08:00:00Z',
      last_seen_at: null,
      user_agent: 'Safari pe iPhone',
      current: false,
    },
  ],
};

function sessions() {
  server.use(http.get(url('/me/sessions'), () => HttpResponse.json(SESSIONS)));
}

function section(title: string): HTMLElement {
  const found = screen.getByRole('heading', { name: title }).closest('section');
  if (!found) throw new Error(`no section for ${title}`);
  return found;
}

const passwordSection = () => section(account.security.password.title);
const emailSection = () => section(account.security.email.title);

describe('schimbarea parolei', () => {
  it('trimite parola curentă și cea nouă', async () => {
    signedIn();
    sessions();
    let body: unknown;
    server.use(
      http.post(url('/me/password'), async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    await screen.findByRole('heading', { name: account.security.password.title });
    const form = within(passwordSection());
    await user.type(form.getByLabelText(account.security.password.current), 'veche-parola-1');
    await user.type(form.getByLabelText(account.security.password.new), 'noua-parola-lunga');
    await user.click(form.getByRole('button', { name: account.security.password.submit }));
    expect(await form.findByText(account.security.password.done)).toBeInTheDocument();
    expect(body).toEqual({ current_password: 'veche-parola-1', new_password: 'noua-parola-lunga' });
  });

  it.each([
    ['invalid_credentials', 401],
    ['weak_password', 422],
  ] as const)('arată eroarea %s', async (code, status) => {
    signedIn();
    sessions();
    server.use(http.post(url('/me/password'), () => HttpResponse.json(apiError(code), { status })));
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    await screen.findByRole('heading', { name: account.security.password.title });
    const form = within(passwordSection());
    await user.type(form.getByLabelText(account.security.password.current), 'veche-parola-1');
    await user.type(form.getByLabelText(account.security.password.new), 'noua-parola-lunga');
    await user.click(form.getByRole('button', { name: account.security.password.submit }));
    expect(await form.findByRole('alert')).toHaveTextContent(account.errors[code]);
    expect(form.queryByText(account.security.password.done)).not.toBeInTheDocument();
  });

  it('nu trimite o parolă nouă prea scurtă', async () => {
    signedIn();
    sessions();
    const post = vi.fn();
    server.use(http.post(url('/me/password'), post));
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    await screen.findByRole('heading', { name: account.security.password.title });
    const form = within(passwordSection());
    await user.type(form.getByLabelText(account.security.password.current), 'veche-parola-1');
    await user.type(form.getByLabelText(account.security.password.new), 'scurta');
    await user.click(form.getByRole('button', { name: account.security.password.submit }));
    expect(await form.findByText(account.validation.password_length)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('schimbarea e-mailului', () => {
  it('trimite adresa nouă cu parola', async () => {
    signedIn();
    sessions();
    let body: unknown;
    server.use(
      http.post(url('/me/email'), async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    await screen.findByRole('heading', { name: account.security.email.title });
    const form = within(emailSection());
    await user.type(form.getByLabelText(account.security.email.new), 'ana@nou.ro');
    await user.type(form.getByLabelText(account.security.email.password), 'parola-mea-1');
    await user.click(form.getByRole('button', { name: account.security.email.submit }));
    expect(await form.findByText(/ana@nou\.ro/)).toBeInTheDocument();
    expect(body).toEqual({ new_email: 'ana@nou.ro', password: 'parola-mea-1' });
  });

  it('contul fără parolă confirmă cu adresa curentă', async () => {
    signedIn({ ...ME, has_password: false });
    sessions();
    let body: unknown;
    server.use(
      http.post(url('/me/email'), async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    await screen.findByRole('heading', { name: account.security.email.title });
    expect(
      screen.queryByRole('heading', { name: account.security.password.title }),
    ).not.toBeInTheDocument();
    const form = within(emailSection());
    await user.type(form.getByLabelText(account.security.email.new), 'ana@nou.ro');
    await user.type(form.getByLabelText(account.security.email.confirmCurrent), ME.email);
    await user.click(form.getByRole('button', { name: account.security.email.submit }));
    await waitFor(() => expect(body).toEqual({ new_email: 'ana@nou.ro', confirm_email: ME.email }));
  });

  it('arată eroarea pentru parola greșită', async () => {
    signedIn();
    sessions();
    server.use(
      http.post(url('/me/email'), () =>
        HttpResponse.json(apiError('invalid_credentials'), { status: 401 }),
      ),
    );
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    await screen.findByRole('heading', { name: account.security.email.title });
    const form = within(emailSection());
    await user.type(form.getByLabelText(account.security.email.new), 'ana@nou.ro');
    await user.type(form.getByLabelText(account.security.email.password), 'gresita');
    await user.click(form.getByRole('button', { name: account.security.email.submit }));
    expect(await form.findByRole('alert')).toHaveTextContent(account.errors.invalid_credentials);
  });
});

describe('sesiunile', () => {
  it('revocarea scoate sesiunea din listă', async () => {
    signedIn();
    sessions();
    let revoked: string | undefined;
    server.use(
      http.delete(url('/me/sessions/:id'), ({ params }) => {
        revoked = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    expect(await screen.findByText(account.security.sessions.current)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Ieși de pe Safari pe iPhone' });
    // Only the other devices can be logged out from here.
    expect(screen.getAllByRole('button', { name: /^Ieși de pe/ })).toHaveLength(1);
    await user.click(button);
    await waitFor(() => expect(screen.queryByText('Safari pe iPhone')).not.toBeInTheDocument());
    expect(revoked).toBe('s2');
    expect(screen.getByText(/Firefox pe Linux/)).toBeInTheDocument();
  });

  it('arată eroarea când revocarea eșuează', async () => {
    signedIn();
    sessions();
    server.use(
      http.delete(url('/me/sessions/:id'), () =>
        HttpResponse.json(apiError('boom'), { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderAccount(<SecurityPage />);
    await user.click(await screen.findByRole('button', { name: 'Ieși de pe Safari pe iPhone' }));
    expect(await screen.findByText(account.security.sessions.revokeError)).toBeInTheDocument();
    expect(screen.getByText('Safari pe iPhone')).toBeInTheDocument();
  });

  it('are link spre autentificarea în doi pași', async () => {
    signedIn();
    sessions();
    renderAccount(<SecurityPage />);
    expect(
      await screen.findByRole('link', { name: account.security.twoFactor.manage }),
    ).toHaveAttribute('href', '/account/security/2fa');
  });
});

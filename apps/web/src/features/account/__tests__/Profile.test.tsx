import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { AccountGate } from '../AccountGate';
import { ACCOUNT_MENU } from '../menu';
import { ProfileForm } from '../ProfileForm';
import { account, apiError, ME, renderAccount, signedIn, url } from './helpers';

const replace = vi.fn();
let pathname = '/account';
vi.mock('@/i18n/navigation', async () => {
  const { Link } = await import('../../auth/__tests__/navigation-mock');
  return {
    Link,
    usePathname: () => pathname,
    useRouter: () => ({ replace, push: vi.fn() }),
  };
});

describe('meniul contului', () => {
  it('are cele 8 intrări și o marchează pe cea curentă', async () => {
    signedIn();
    pathname = '/account/security/2fa';
    renderAccount(
      <AccountGate>
        <p>conținut</p>
      </AccountGate>,
    );
    const nav = await screen.findByRole('navigation', { name: account.nav.label });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(
      ACCOUNT_MENU.map((entry) => account.nav[entry.key]),
    );
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      ACCOUNT_MENU.map((entry) => entry.href),
    );
    expect(within(nav).getByRole('link', { name: account.nav.security })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('conținut')).toBeInTheDocument();
  });

  it('trimite anonimul la autentificare cu next', async () => {
    server.use(
      http.get(url('/auth/me'), () => HttpResponse.json(apiError('unauthorized'), { status: 401 })),
    );
    pathname = '/account';
    renderAccount(
      <AccountGate>
        <p>conținut</p>
      </AccountGate>,
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?next=%2Faccount'));
    expect(screen.queryByText('conținut')).not.toBeInTheDocument();
  });
});

describe('profilul', () => {
  it('trimite numele și limba', async () => {
    signedIn();
    let body: unknown;
    server.use(
      http.patch(url('/me'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...ME, display_name: 'Ana Maria', locale: 'en' });
      }),
    );
    const user = userEvent.setup();
    renderAccount(<ProfileForm />);
    const name = await screen.findByLabelText(account.profile.displayName);
    await user.clear(name);
    await user.type(name, 'Ana Maria');
    await user.click(screen.getByRole('radio', { name: account.profile.languages.en }));
    await user.click(screen.getByRole('button', { name: account.profile.save }));
    expect(await screen.findByText(account.profile.saved)).toBeInTheDocument();
    expect(body).toEqual({ display_name: 'Ana Maria', locale: 'en' });
  });

  it('nu trimite un nume prea scurt', async () => {
    signedIn();
    const patch = vi.fn();
    server.use(http.patch(url('/me'), patch));
    const user = userEvent.setup();
    renderAccount(<ProfileForm />);
    const name = await screen.findByLabelText(account.profile.displayName);
    await user.clear(name);
    await user.type(name, 'A');
    await user.click(screen.getByRole('button', { name: account.profile.save }));
    expect(await screen.findByText(account.validation.name_length)).toBeInTheDocument();
    expect(patch).not.toHaveBeenCalled();
  });

  it('arată eroarea serverului', async () => {
    signedIn();
    server.use(http.patch(url('/me'), () => HttpResponse.json(apiError('boom'), { status: 500 })));
    const user = userEvent.setup();
    renderAccount(<ProfileForm />);
    await screen.findByLabelText(account.profile.displayName);
    await user.click(screen.getByRole('button', { name: account.profile.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(account.errors.generic);
    expect(screen.queryByText(account.profile.saved)).not.toBeInTheDocument();
  });
});

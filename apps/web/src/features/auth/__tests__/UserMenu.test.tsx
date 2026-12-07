import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/test/server';

import { UserMenu, initials } from '../UserMenu';
import { apiError, ME, renderAuth, url } from './helpers';
import { replace } from './navigation-mock';

vi.mock('@/i18n/navigation', async () => await import('./navigation-mock'));

beforeEach(() => replace.mockClear());

function signedIn(roles: { role: string; scope: null }[] = []) {
  server.use(http.get(url('/me'), () => HttpResponse.json({ ...ME, roles })));
}

describe('UserMenu', () => {
  it('invites anonymous visitors to log in', async () => {
    server.use(
      http.get(url('/me'), () => HttpResponse.json(apiError('unauthorized', 401), { status: 401 })),
    );
    renderAuth(<UserMenu />);
    expect(await screen.findByRole('link', { name: 'Intră în cont' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('shows the initials and the account links, without Admin for plain users', async () => {
    signedIn([{ role: 'editor', scope: null }]);
    renderAuth(<UserMenu />);
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', { name: /Meniul contului pentru Ana Pop/ });
    expect(trigger).toHaveTextContent('AP');
    await user.click(trigger);
    for (const name of ['Contul meu', 'Activități', 'Salvate']) {
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('menuitem', { name: 'Ieși' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Administrare' })).not.toBeInTheDocument();
  });

  it.each(['admin', 'moderator'])('shows Administrare for the %s role', async (role) => {
    signedIn([{ role, scope: null }]);
    renderAuth(<UserMenu />);
    await userEvent.setup().click(await screen.findByRole('button', { name: /Meniul contului/ }));
    expect(screen.getByRole('menuitem', { name: 'Administrare' })).toHaveAttribute(
      'href',
      '/admin',
    );
  });

  it('logs out and returns home', async () => {
    signedIn();
    let called = false;
    server.use(
      http.post(url('/logout'), () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderAuth(<UserMenu />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Meniul contului/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Ieși' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(called).toBe(true);
  });
});

describe('initials', () => {
  it.each([
    ['Ana Pop', 'AP'],
    ['  ana  maria  pop ', 'AM'],
    ['Ștefan', 'Ș'],
    ['', '?'],
  ])('%s → %s', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});

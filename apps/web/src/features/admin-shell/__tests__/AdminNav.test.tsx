import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminGate } from '../AdminGate';
import { visibleMenu } from '../menu';

const replace = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => '/admin',
  useRouter: () => ({ replace, push: vi.fn() }),
}));

function mount() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ common, admin }}>
      <QueryClientProvider client={makeQueryClient()}>
        <AdminGate>
          <p>conținut</p>
        </AdminGate>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function me(roles: string[]) {
  server.use(
    http.get(`${API_URL}/api/v1/auth/me`, () =>
      HttpResponse.json({
        id: 'u1',
        email: 'a@b.ro',
        email_verified: true,
        display_name: 'A',
        locale: 'ro',
        roles: roles.map((role) => ({ role, scope: null })),
      }),
    ),
  );
}

async function labels(): Promise<string[]> {
  const nav = await screen.findByRole('navigation', { name: admin.nav.label });
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent ?? '');
}

describe('meniul de administrare', () => {
  it('adminul vede toate secțiunile', async () => {
    me(['admin']);
    mount();
    const items = await labels();
    expect(items).toEqual(
      expect.arrayContaining([
        admin.nav.users,
        admin.nav.moderation,
        admin.nav.audit,
        admin.nav.imports,
        admin.nav.insights,
      ]),
    );
  });

  it('moderatorul vede doar moderarea', async () => {
    me(['moderator']);
    mount();
    const items = await labels();
    expect(items).toContain(admin.nav.moderation);
    expect(items).not.toContain(admin.nav.users);
    expect(items).not.toContain(admin.nav.audit);
  });

  it('editorul vede traseele și zonele, nu utilizatorii', async () => {
    me(['editor']);
    mount();
    const items = await labels();
    expect(items).toEqual(
      expect.arrayContaining([admin.nav.trails, admin.nav.verification, admin.nav.areas]),
    );
    expect(items).not.toContain(admin.nav.users);
  });

  it('administratorul de zonă vede alertele, regulile și statisticile', async () => {
    me(['park_admin']);
    mount();
    const items = await labels();
    expect(items).toEqual(
      expect.arrayContaining([admin.nav.alerts, admin.nav.areaRules, admin.nav.insights]),
    );
    expect(items).not.toContain(admin.nav.moderation);
  });

  it('fără rol de administrare afișează refuzul, fără meniu', async () => {
    me(['guide']);
    mount();
    expect(await screen.findByText(admin.access.forbiddenTitle)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByText('conținut')).not.toBeInTheDocument();
  });

  it('vizitatorul anonim e trimis la autentificare', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/auth/me`, () =>
        HttpResponse.json(
          { error: { code: 'unauthorized', message: 'no' } },
          { status: 401 },
        ),
      ),
    );
    mount();
    await screen.findByText(admin.access.redirecting);
    expect(replace).toHaveBeenCalledWith('/login?next=%2Fadmin');
  });

  it('meniul calculat corespunde rolurilor', () => {
    expect(visibleMenu(['guide'])).toEqual([]);
    expect(visibleMenu(['admin']).length).toBeGreaterThan(8);
  });
});

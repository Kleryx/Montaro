import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { HazardsSection } from '../HazardsSection';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/trasee/test',
}));

const URL_LIST = `${API_URL}/api/v1/hazards`;
const DAY = 24 * 60 * 60 * 1000;

function hazard(id: string, overrides: Record<string, unknown> = {}) {
  const observed = Date.now() - 3 * DAY;
  return {
    id,
    type: 'bear',
    geometry: { type: 'Point', coordinates: [25.46, 45.41] },
    observed_at: new Date(observed).toISOString(),
    expires_at: new Date(observed + 7 * DAY).toISOString(),
    text: 'Urs văzut lângă pârâu.',
    author: { id: 'u-1', display_name: 'Ana' },
    confirmations: 2,
    status: 'visible',
    ...overrides,
  };
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <HazardsSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('HazardsSection', () => {
  it('cere rapoartele traseului și le arată cu eticheta „neverificat” și vârsta', async () => {
    let requested: string | null = null;
    server.use(
      http.get(URL_LIST, ({ request }) => {
        requested = new URL(request.url).searchParams.get('trail_slug');
        return HttpResponse.json({
          items: [
            hazard('h-1'),
            hazard('h-2', { type: 'sheepdog', text: 'Câini la stână.', confirmations: 0 }),
            hazard('h-3', { status: 'hidden', text: 'Ascuns.' }),
          ],
        });
      }),
    );
    renderSection();
    const list = await screen.findByRole('list', { name: 'Rapoarte de pericol' });
    expect(requested).toBe(FULL.slug);
    const items = within(list).getAllByRole('article');
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByText('Urs')).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText('Urs văzut lângă pârâu.')).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText(/observat acum 3 zile/)).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText('2 confirmări')).toBeInTheDocument();
    expect(
      within(items[0] as HTMLElement).getByText('Raport comunitar, neverificat'),
    ).toBeVisible();
    expect(within(items[1] as HTMLElement).getByText('Câini de stână')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('nicio confirmare')).toBeInTheDocument();
    expect(screen.queryByText('Ascuns.')).not.toBeInTheDocument();
    expect(screen.getAllByText('Raport comunitar, neverificat').length).toBeGreaterThanOrEqual(3);
  });

  it('o listă goală nu spune că traseul nu are pericole', async () => {
    server.use(http.get(URL_LIST, () => HttpResponse.json({ items: [] })));
    renderSection();
    expect(await screen.findByText('Niciun raport activ lângă acest traseu.')).toBeInTheDocument();
    expect(screen.getByText(/nu înseamnă că traseul nu are pericole/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Raportează un pericol' })).toBeInTheDocument();
  });

  it('„Confirm și eu” trimite cererea și actualizează numărul', async () => {
    let confirmed = false;
    server.use(
      http.get(URL_LIST, () => HttpResponse.json({ items: [hazard('h-1')] })),
      http.post(`${URL_LIST}/h-1/confirm`, () => {
        confirmed = true;
        return HttpResponse.json(hazard('h-1', { confirmations: 3 }));
      }),
    );
    renderSection();
    await screen.findByText('2 confirmări');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm și eu' }));
    expect(await screen.findByText('3 confirmări')).toBeInTheDocument();
    expect(confirmed).toBe(true);
    expect(screen.getByRole('button', { name: 'Confirmat' })).toBeDisabled();
  });

  it.each([
    [401, 'unauthorized', 'Autentifică-te ca să confirmi un raport.'],
    [403, 'email_not_verified', 'Verifică mai întâi adresa de e-mail, apoi poți confirma.'],
    [429, 'rate_limited', 'Prea multe cereri. Încearcă din nou puțin mai târziu.'],
    [409, 'already_confirmed', 'Ai confirmat deja acest raport.'],
  ])(
    'erorea %i la confirmare are mesaj și numărul nu se schimbă',
    async (status, code, message) => {
      server.use(
        http.get(URL_LIST, () => HttpResponse.json({ items: [hazard('h-1')] })),
        http.post(`${URL_LIST}/h-1/confirm`, () =>
          HttpResponse.json({ error: { code, message: 'x', details: {} } }, { status }),
        ),
      );
      renderSection();
      await screen.findByText('2 confirmări');
      await userEvent.click(screen.getByRole('button', { name: 'Confirm și eu' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByText('2 confirmări')).toBeInTheDocument();
    },
  );

  it('arată eroarea de încărcare și permite reîncercarea', async () => {
    let fail = true;
    server.use(
      http.get(URL_LIST, () =>
        fail
          ? HttpResponse.json(
              { error: { code: 'internal_error', message: 'x', details: {} } },
              { status: 500 },
            )
          : HttpResponse.json({ items: [hazard('h-1')] }),
      ),
    );
    renderSection();
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      'Rapoartele de pericol nu au putut fi încărcate.',
    );
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    expect(await screen.findByText('Urs văzut lângă pârâu.')).toBeInTheDocument();
  });

  it('deschide formularul din secțiune', async () => {
    server.use(http.get(URL_LIST, () => HttpResponse.json({ items: [] })));
    renderSection();
    await userEvent.click(await screen.findByRole('button', { name: 'Raportează un pericol' }));
    expect(screen.getByRole('form', { name: 'Raportează un pericol' })).toBeInTheDocument();
  });

  it('are textele în engleză', async () => {
    server.use(http.get(URL_LIST, () => HttpResponse.json({ items: [hazard('h-1')] })));
    renderSection('en');
    expect(await screen.findByText('Bear')).toBeInTheDocument();
    expect(screen.getByText(/observed 3 days ago/)).toBeInTheDocument();
    expect(screen.getByText('2 confirmations')).toBeInTheDocument();
    expect(screen.getAllByText('Community report, unverified').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'I confirm too' })).toBeInTheDocument();
  });
});

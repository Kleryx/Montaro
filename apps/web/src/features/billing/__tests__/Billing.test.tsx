import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/billing.json';
import ro from '../../../../../../packages/i18n/locales/ro/billing.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { Billing } from '../Billing';
import { goTo } from '../redirect';
import { Supporter } from '../Supporter';
import { SupporterBadge } from '../SupporterBadge';
import { SupporterResult } from '../SupporterResult';

vi.mock('@/i18n/navigation', () => import('../../auth/__tests__/navigation-mock'));
vi.mock('../redirect', () => ({ goTo: vi.fn() }));

const url = (path: string) => `${API_URL}/api/v1${path}`;
const apiError = (code: string) => ({ error: { code, message: code, details: {} } });

// 5xx answers are retried once (see query-client), which takes about a second.
const RETRY = { timeout: 5000 };

const PLANS = {
  items: [
    {
      id: 'supporter_yearly',
      price_ron: 149,
      interval: 'year',
      benefits: ['supporter_badge', 'beta_access'],
    },
    {
      id: 'supporter_monthly',
      price_ron: 19,
      interval: 'month',
      benefits: ['supporter_badge', 'beta_access'],
    },
  ],
};

function mount(ui: ReactElement, locale: 'ro' | 'en' = 'ro') {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale={locale}
        messages={{ billing: locale === 'ro' ? ro : en }}
        timeZone="Europe/Bucharest"
      >
        <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

function plans() {
  server.use(http.get(url('/billing/plans'), () => HttpResponse.json(PLANS)));
}

function entitlements(body: Record<string, unknown>) {
  server.use(http.get(url('/me/entitlements'), () => HttpResponse.json(body)));
}

beforeEach(() => {
  vi.mocked(goTo).mockClear();
});

describe('Supporter', () => {
  it('afișează integral lista „Rămâne gratuit pentru toți”', async () => {
    plans();
    mount(<Supporter />);
    const free = screen.getByRole('region', { name: 'Rămâne gratuit pentru toți' });
    const items = within(free)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(items).toEqual([
      'Hărți și trasee',
      'Utilizare offline',
      'Funcții de siguranță',
      'Alerte',
      'Vreme',
      'Planuri de tură',
      'Partajarea locației',
      'Exporturi',
    ]);
    expect(screen.getByRole('region', { name: 'Pentru ce se folosesc banii' })).toBeInTheDocument();
    await screen.findAllByRole('button', { name: /Devino susținător/ });
  });

  it('arată cele două planuri cu prețurile din API, lunar întâi', async () => {
    plans();
    mount(<Supporter />);
    const buttons = await screen.findAllByRole('button', { name: /Devino susținător/ });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName('Devino susținător, plan Lunar');
    expect(screen.getByText(/19\s*RON pe lună/)).toBeInTheDocument();
    expect(screen.getByText(/149\s*RON pe an/)).toBeInTheDocument();
  });

  it('trimite plan_id la checkout și duce la checkout_url', async () => {
    plans();
    let body: unknown;
    server.use(
      http.post(url('/billing/checkout'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ checkout_url: 'https://checkout.exemplu.ro/s/1' });
      }),
    );
    mount(<Supporter />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Devino susținător, plan Anual' }),
    );
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('https://checkout.exemplu.ro/s/1'));
    expect(body).toEqual({ plan_id: 'supporter_yearly' });
  });

  it('503 pe checkout afișează mesajul și nu redirecționează', async () => {
    plans();
    server.use(
      http.post(url('/billing/checkout'), () =>
        HttpResponse.json(apiError('provider_not_configured'), { status: 503 }),
      ),
    );
    mount(<Supporter />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Devino susținător, plan Lunar' }),
    );
    expect(await screen.findByText('Abonamentul nu e disponibil încă.')).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('503 la încărcarea planurilor afișează mesajul', async () => {
    server.use(
      http.get(url('/billing/plans'), () =>
        HttpResponse.json(apiError('provider_not_configured'), { status: 503 }),
      ),
    );
    mount(<Supporter />);
    expect(
      await screen.findByText('Abonamentul nu e disponibil încă.', {}, RETRY),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Devino susținător/ })).toBeNull();
  });

  it('401 trimite spre autentificare, 409 spre gestionare', async () => {
    plans();
    server.use(
      http.post(url('/billing/checkout'), () =>
        HttpResponse.json(apiError('unauthorized'), { status: 401 }),
      ),
    );
    mount(<Supporter />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Devino susținător, plan Lunar' }),
    );
    expect(await screen.findByText('Trebuie să fii autentificat ca să te abonezi.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Autentifică-te' })).toHaveAttribute(
      'href',
      '/login?next=%2Fsupporter',
    );

    server.use(
      http.post(url('/billing/checkout'), () =>
        HttpResponse.json(apiError('already_subscribed'), { status: 409 }),
      ),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Devino susținător, plan Lunar' }));
    expect(await screen.findByText('Ești deja abonat.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Gestionează abonamentul' })).toHaveAttribute(
      'href',
      '/account/billing',
    );
  });

  it('502 afișează eroarea furnizorului, nu un succes', async () => {
    plans();
    server.use(
      http.post(url('/billing/checkout'), () =>
        HttpResponse.json(apiError('provider_unavailable'), { status: 502 }),
      ),
    );
    mount(<Supporter />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Devino susținător, plan Lunar' }),
    );
    expect(await screen.findByText(/Furnizorul de plăți nu răspunde/)).toBeVisible();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('funcționează și în engleză', async () => {
    plans();
    mount(<Supporter />, 'en');
    expect(screen.getByRole('heading', { name: 'Stays free for everyone' })).toBeInTheDocument();
    expect(await screen.findByText(/RON\s*per month|per month/)).toBeInTheDocument();
  });
});

describe('Billing (/account/billing)', () => {
  it('susținătorul vede insigna, valabilitatea și deschide portalul', async () => {
    entitlements({
      supporter: true,
      valid_until: '2027-01-15T00:00:00Z',
      benefits: ['supporter_badge'],
    });
    server.use(
      http.post(url('/billing/portal'), () =>
        HttpResponse.json({ portal_url: 'https://portal.exemplu.ro/p/1' }),
      ),
    );
    mount(<Billing />);
    expect(await screen.findByText('Susținător')).toBeInTheDocument();
    expect(screen.getByText('Abonamentul de susținător e activ.')).toBeInTheDocument();
    expect(screen.getByText(/Valabil până la 15 ianuarie 2027/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Gestionează abonamentul' }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('https://portal.exemplu.ro/p/1'));
  });

  it('valabilitate lipsă se afișează „necunoscut”', async () => {
    entitlements({ supporter: true, valid_until: null, benefits: [] });
    mount(<Billing />);
    expect(await screen.findByText('Valabilitate: necunoscut.')).toBeInTheDocument();
  });

  it('un utilizator fără abonament nu vede insigna și poate merge la /supporter', async () => {
    entitlements({ supporter: false, valid_until: null, benefits: [] });
    mount(<Billing />);
    expect(await screen.findByText(/Nu ai un abonament de susținător/)).toBeInTheDocument();
    expect(screen.queryByText('Susținător')).toBeNull();
    expect(screen.getByRole('link', { name: 'Devino susținător' })).toHaveAttribute(
      'href',
      '/supporter',
    );
  });

  it('503 la portal afișează mesajul', async () => {
    entitlements({ supporter: true, valid_until: null, benefits: [] });
    server.use(
      http.post(url('/billing/portal'), () =>
        HttpResponse.json(apiError('provider_not_configured'), { status: 503 }),
      ),
    );
    mount(<Billing />);
    await userEvent.click(await screen.findByRole('button', { name: 'Gestionează abonamentul' }));
    expect(await screen.findByText('Abonamentul nu e disponibil încă.')).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });

  it('eroarea la încărcarea stării e afișată', async () => {
    server.use(
      http.get(url('/me/entitlements'), () =>
        HttpResponse.json(apiError('internal'), { status: 500 }),
      ),
    );
    mount(<Billing />);
    expect(
      await screen.findByText('Nu am putut încărca starea abonamentului.', {}, RETRY),
    ).toBeVisible();
  });
});

describe('SupporterBadge și paginile de rezultat', () => {
  it('insigna are textul tradus', () => {
    mount(<SupporterBadge />, 'en');
    expect(screen.getByText('Supporter')).toBeInTheDocument();
  });

  it('succes și anulare au titlu și acțiune', () => {
    const { unmount } = mount(<SupporterResult kind="success" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Îți mulțumim' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vezi starea abonamentului' })).toHaveAttribute(
      'href',
      '/account/billing',
    );
    unmount();
    mount(<SupporterResult kind="cancel" />);
    expect(screen.getByRole('link', { name: 'Înapoi la planuri' })).toHaveAttribute(
      'href',
      '/supporter',
    );
  });
});

describe('traduceri', () => {
  it('ro și en au aceleași chei', () => {
    const keys = (o: unknown, p = ''): string[] =>
      Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null ? keys(v, `${p}${k}.`) : [`${p}${k}`],
      );
    expect(keys(en).sort()).toEqual(keys(ro).sort());
  });
});

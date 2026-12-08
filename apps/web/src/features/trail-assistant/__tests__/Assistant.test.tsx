import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AssistantSection } from '../AssistantSection';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => `/trails/${FULL.slug}`,
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const ASK = `${API_URL}/api/v1/trails/${FULL.slug}/ask`;
const ME = `${API_URL}/api/v1/auth/me`;
const error = (code: string, status: number) =>
  HttpResponse.json({ error: { code, message: code, details: {} } }, { status });

function signedIn() {
  server.use(
    http.get(ME, () => HttpResponse.json({ id: 'u-1', display_name: 'Ana', locale: 'ro' })),
  );
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <AssistantSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function ask(text: string) {
  await userEvent.type(await screen.findByLabelText('Întrebarea ta'), text);
  await userEvent.click(screen.getByRole('button', { name: 'Întreabă' }));
}

describe('AssistantSection', () => {
  it('arată răspunsul cu eticheta și câmpurile folosite', async () => {
    signedIn();
    let body: unknown;
    server.use(
      http.post(ASK, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          answer: 'Sunt 3 cabane pe traseu.',
          used_fields: ['pois', 'steepest'],
          refused: false,
        });
      }),
    );
    renderSection();
    await ask('Câte cabane sunt?');
    expect(await screen.findByText('Sunt 3 cabane pe traseu.')).toBeInTheDocument();
    expect(
      screen.getByText('Răspuns generat automat din datele de pe această pagină'),
    ).toBeInTheDocument();
    expect(screen.getByText(/puncte de interes, cele mai abrupte porțiuni/)).toBeInTheDocument();
    expect(body).toEqual({ question: 'Câte cabane sunt?', locale: 'ro' });
  });

  it('nu pune eticheta „generat automat” pe un refuz', async () => {
    signedIn();
    server.use(
      http.post(ASK, () =>
        HttpResponse.json({
          answer: 'Nu am informații despre asta în datele Montaro.',
          used_fields: [],
          refused: true,
        }),
      ),
    );
    renderSection();
    await ask('Ce vreme e mâine?');
    expect(
      await screen.findByText('Nu am informații despre asta în datele Montaro.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/generat automat/)).not.toBeInTheDocument();
  });

  it('cere autentificarea pentru vizitatori, fără formular', async () => {
    server.use(http.get(ME, () => error('unauthorized', 401)));
    renderSection();
    const link = await screen.findByRole('link', { name: 'Autentifică-te ca să pui o întrebare' });
    expect(link).toHaveAttribute(
      'href',
      `/login?next=${encodeURIComponent(`/trails/${FULL.slug}`)}`,
    );
    expect(screen.queryByLabelText('Întrebarea ta')).not.toBeInTheDocument();
  });

  it.each([
    [
      'provider_not_configured',
      503,
      'Asistentul nu este configurat. Folosește datele de pe pagină.',
    ],
    ['rate_limited', 429, 'Ai pus prea multe întrebări. Încearcă din nou peste puțin timp.'],
    [
      'provider_unavailable',
      502,
      'Asistentul nu este disponibil acum. Încearcă din nou mai târziu.',
    ],
  ])('arată eroarea %s, nu un succes fals', async (code, status, message) => {
    signedIn();
    server.use(http.post(ASK, () => error(code, status)));
    renderSection();
    await ask('Câte cabane sunt?');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/generat automat/)).not.toBeInTheDocument();
  });

  it('nu trimite o întrebare prea scurtă', async () => {
    signedIn();
    renderSection();
    await userEvent.type(await screen.findByLabelText('Întrebarea ta'), 'Hm?');
    expect(screen.getByRole('button', { name: 'Întreabă' })).toBeDisabled();
  });

  it('are textele în engleză', async () => {
    signedIn();
    server.use(
      http.post(ASK, () =>
        HttpResponse.json({ answer: 'There are 3 huts.', used_fields: ['pois'], refused: false }),
      ),
    );
    renderSection('en');
    await userEvent.type(await screen.findByLabelText('Your question'), 'How many huts?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText('There are 3 huts.')).toBeInTheDocument();
    expect(
      screen.getByText('Automatically generated answer from the data on this page'),
    ).toBeInTheDocument();
    expect(screen.getByText(/points of interest/)).toBeInTheDocument();
  });
});

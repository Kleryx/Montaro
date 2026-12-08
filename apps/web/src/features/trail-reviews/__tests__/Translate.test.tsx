import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { TranslatedText } from '../Translate';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/trasee/test',
}));

const URL = `${API_URL}/api/v1/translate`;
const ORIGINAL = 'The path is well marked.';

function renderText(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <TranslatedText reviewId="r1" text={ORIGINAL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function error(status: number, code: string) {
  return HttpResponse.json({ error: { code, message: code, details: {} } }, { status });
}

describe('TranslatedText', () => {
  it('traduce doar la cerere, arată eticheta și lasă originalul la un clic distanță', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(URL, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ text: 'Poteca e bine marcată.', provider: 'x', cached: false });
      }),
    );
    const user = userEvent.setup();
    renderText();
    expect(screen.getByText(ORIGINAL)).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Tradu' }));
    expect(await screen.findByText('Poteca e bine marcată.')).toBeInTheDocument();
    expect(screen.getByText('Traducere automată (poate conține erori)')).toBeInTheDocument();
    expect(screen.queryByText(ORIGINAL)).not.toBeInTheDocument();
    expect(bodies).toEqual([{ target_type: 'review', target_id: 'r1', to: 'ro' }]);

    await user.click(screen.getByRole('button', { name: 'Vezi originalul' }));
    expect(screen.getByText(ORIGINAL)).toBeInTheDocument();
    expect(screen.queryByText('Poteca e bine marcată.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Vezi traducerea' }));
    expect(screen.getByText('Poteca e bine marcată.')).toBeInTheDocument();
  });

  it('în engleză cere traducerea în engleză, cu eticheta englezească', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(URL, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ text: 'Well marked.', provider: 'x', cached: true });
      }),
    );
    const user = userEvent.setup();
    renderText('en');
    await user.click(screen.getByRole('button', { name: 'Translate' }));
    expect(await screen.findByText('Machine translation (may contain errors)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See the original' })).toBeInTheDocument();
    expect(bodies).toEqual([{ target_type: 'review', target_id: 'r1', to: 'en' }]);
  });

  it.each([
    [503, 'provider_not_configured', 'Traducerea nu e disponibilă acum.'],
    [502, 'provider_unavailable', 'Traducerea nu e disponibilă acum.'],
    [422, 'translation_not_needed', 'Recenzia e deja în limba ta.'],
    [429, 'rate_limited', 'Ai atins limita de 30 de traduceri pe oră. Încearcă mai târziu.'],
  ])(
    'eroarea %i (%s) apare în interfață, textul original rămâne',
    async (status, code, message) => {
      server.use(http.post(URL, () => error(status, code)));
      const user = userEvent.setup();
      renderText();
      await user.click(screen.getByRole('button', { name: 'Tradu' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByText(ORIGINAL)).toBeInTheDocument();
      expect(screen.queryByText(/Traducere automată/)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tradu' })).toBeEnabled();
    },
  );
});

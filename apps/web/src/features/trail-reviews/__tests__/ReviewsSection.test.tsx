import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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

import { ReviewsSection } from '../ReviewsSection';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/trasee/test',
}));

const BASE = `${API_URL}/api/v1/trails/${FULL.slug}/reviews`;
const ME = `${API_URL}/api/v1/auth/me`;

function review(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    author: { id: `u-${id}`, display_name: `Autor ${id}` },
    rating: 4,
    text: `Text ${id}`,
    hiked_on: '2026-10-03',
    helpful_count: 2,
    created_at: '2026-10-04T08:00:00Z',
    updated_at: '2026-10-04T08:00:00Z',
    ...overrides,
  };
}

const SUMMARY = {
  count: 12,
  average: 4.3,
  distribution: { '1': 0, '2': 1, '3': 2, '4': 3, '5': 6 },
};

function error(status: number, code: string) {
  return HttpResponse.json({ error: { code, message: code, details: {} } }, { status });
}

function asUser() {
  server.use(http.get(ME, () => HttpResponse.json({ id: 'me', display_name: 'Eu', locale: 'ro' })));
}
function asAnonymous() {
  server.use(http.get(ME, () => error(401, 'unauthorized')));
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <ReviewsSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('ReviewsSection', () => {
  it('arată rezumatul cu numărul de recenzii și distribuția, apoi lista', async () => {
    asAnonymous();
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: [review('1'), review('2')],
          next_cursor: null,
          summary: SUMMARY,
        }),
      ),
    );
    renderSection();
    expect(await screen.findByText('4,3 din 5 (12 recenzii)')).toBeInTheDocument();
    const rows = within(screen.getByRole('list', { name: 'Distribuția notelor' })).getAllByRole(
      'listitem',
    );
    expect(rows.map((row) => row.textContent)).toEqual(['56', '43', '32', '21', '10']);
    const list = screen.getByRole('list', { name: 'Recenziile drumeților' });
    expect(within(list).getAllByRole('article')).toHaveLength(2);
    expect(within(list).getAllByText('4 din 5')).toHaveLength(2);
    expect(within(list).getAllByText('Parcurs la 3 octombrie 2026')).toHaveLength(2);
    expect(
      screen.getByRole('link', { name: 'Intră în cont ca să scrii o recenzie' }),
    ).toHaveAttribute('href', `/login?next=${encodeURIComponent(`/trails/${FULL.slug}`)}`);
  });

  it('fără recenzii: „Încă nu există recenzii.”, fără medie', async () => {
    asAnonymous();
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: [],
          next_cursor: null,
          summary: { count: 0, average: null, distribution: {} },
        }),
      ),
    );
    renderSection();
    expect(await screen.findByText('Încă nu există recenzii.')).toBeInTheDocument();
    expect(screen.queryByText(/din 5 \(/)).not.toBeInTheDocument();
  });

  it('în engleză folosește textele englezești', async () => {
    asAnonymous();
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: [review('1')],
          next_cursor: null,
          summary: { ...SUMMARY, count: 1 },
        }),
      ),
    );
    renderSection('en');
    expect(await screen.findByText('4.3 out of 5 (1 review)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in to write a review' })).toBeInTheDocument();
  });

  it('sortarea și paginarea cer pagina potrivită', async () => {
    asAnonymous();
    const seen: string[] = [];
    server.use(
      http.get(BASE, ({ request }) => {
        const url = new URL(request.url);
        seen.push(`${url.searchParams.get('sort')}|${url.searchParams.get('cursor') ?? ''}`);
        const second = url.searchParams.get('cursor') === 'c2';
        return HttpResponse.json({
          items: [review(second ? '2' : '1')],
          next_cursor: second ? null : 'c2',
          summary: SUMMARY,
        });
      }),
    );
    renderSection();
    await screen.findByText('Text 1');
    await userEvent.click(screen.getByRole('button', { name: 'Mai multe recenzii' }));
    expect(await screen.findByText('Text 2')).toBeInTheDocument();
    expect(screen.getByText('Text 1')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Sortare'), 'helpful');
    await waitFor(() => expect(seen).toContain('helpful|'));
    expect(seen.slice(0, 2)).toEqual(['recent|', 'recent|c2']);
  });

  it('„Util” trimite o dată și arată numărul nou; propria recenzie nu are buton', async () => {
    asUser();
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: [review('1'), review('mine', { author: { id: 'me', display_name: 'Eu' } })],
          next_cursor: null,
          summary: SUMMARY,
        }),
      ),
      http.post(`${API_URL}/api/v1/reviews/1/helpful`, () =>
        HttpResponse.json({ helpful_count: 3 }),
      ),
    );
    renderSection();
    const button = await screen.findByRole('button', { name: /Autor 1/ });
    await userEvent.click(button);
    expect(
      await screen.findByRole('button', { name: /Util \(3\), marcat de tine/ }),
    ).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Autor mine/ })).not.toBeInTheDocument();
  });

  it('formularul creează, apoi editează și șterge recenzia proprie', async () => {
    asUser();
    let mine: ReturnType<typeof review> | null = null;
    const bodies: unknown[] = [];
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: mine ? [mine] : [],
          next_cursor: null,
          summary: mine ? { ...SUMMARY, count: 1 } : { count: 0, average: null, distribution: {} },
        }),
      ),
      http.put(`${BASE}/me`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        bodies.push(body);
        mine = review('mine', { ...body, author: { id: 'me', display_name: 'Eu' } });
        return HttpResponse.json(mine);
      }),
      http.delete(`${BASE}/me`, () => {
        mine = null;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderSection();
    await screen.findByRole('heading', { name: 'Scrie o recenzie' });

    // Validation first: nothing is sent.
    await userEvent.click(screen.getByRole('button', { name: 'Publică recenzia' }));
    expect(await screen.findByText('Alege o notă de la 1 la 5.')).toBeInTheDocument();
    expect(screen.getByText('Alege data parcurgerii.')).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    await userEvent.click(screen.getByRole('radio', { name: '5 din 5' }));
    await userEvent.type(screen.getByLabelText('Data parcurgerii'), '2026-10-03');
    await userEvent.type(screen.getByLabelText(/Experiența ta/), 'Frumos');
    expect(screen.getByText('6 / 2000')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Publică recenzia' }));
    expect(await screen.findByText('Recenzia ta a fost salvată.')).toBeInTheDocument();
    expect(bodies[0]).toEqual({ rating: 5, text: 'Frumos', hiked_on: '2026-10-03' });

    // Now it is an edit.
    expect(
      await screen.findByRole('heading', { name: 'Editează recenzia ta' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: '2 din 5' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salvează modificările' }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({ rating: 2 });

    await userEvent.click(screen.getByRole('button', { name: 'Șterge recenzia' }));
    await userEvent.click(screen.getByRole('button', { name: 'Da, șterge' }));
    expect(await screen.findByText('Recenzia ta a fost ștearsă.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Scrie o recenzie' })).toBeInTheDocument();
  });

  it('grupul de note se parcurge cu tastatura', async () => {
    asUser();
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: [],
          next_cursor: null,
          summary: { count: 0, average: null, distribution: {} },
        }),
      ),
    );
    renderSection();
    const group = await screen.findByRole('group', { name: 'Nota ta' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(5);
    radios[0]?.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(radios[1]).toBeChecked();
  });

  it('403 email_not_verified: mesaj și „Retrimite e-mailul de verificare”', async () => {
    asUser();
    const resent: unknown[] = [];
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: [],
          next_cursor: null,
          summary: { count: 0, average: null, distribution: {} },
        }),
      ),
      http.put(`${BASE}/me`, () => error(403, 'email_not_verified')),
      http.post(`${API_URL}/api/v1/auth/resend-verification`, async ({ request }) => {
        resent.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderSection();
    await screen.findByRole('heading', { name: 'Scrie o recenzie' });
    await userEvent.click(screen.getByRole('radio', { name: '4 din 5' }));
    await userEvent.type(screen.getByLabelText('Data parcurgerii'), '2026-10-03');
    await userEvent.click(screen.getByRole('button', { name: 'Publică recenzia' }));
    expect(
      await screen.findByText('Adresa ta de e-mail nu e verificată încă.'),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Adresa ta de e-mail'), 'eu@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Retrimite e-mailul de verificare' }));
    await waitFor(() => expect(resent).toEqual([{ email: 'eu@example.com' }]));
  });

  it('429 rate_limited arată mesajul limitei, nu un succes', async () => {
    asUser();
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          items: [],
          next_cursor: null,
          summary: { count: 0, average: null, distribution: {} },
        }),
      ),
      http.put(`${BASE}/me`, () => error(429, 'rate_limited')),
    );
    renderSection();
    await screen.findByRole('heading', { name: 'Scrie o recenzie' });
    await userEvent.click(screen.getByRole('radio', { name: '4 din 5' }));
    await userEvent.type(screen.getByLabelText('Data parcurgerii'), '2026-10-03');
    await userEvent.click(screen.getByRole('button', { name: 'Publică recenzia' }));
    expect(
      await screen.findByText('Ai atins limita de 10 recenzii pe zi. Încearcă din nou mâine.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Recenzia ta a fost salvată.')).not.toBeInTheDocument();
  });

  it('eroarea la încărcare are buton de reîncercare', async () => {
    asAnonymous();
    server.use(http.get(BASE, () => error(500, 'internal_error')));
    renderSection();
    expect(
      await screen.findByText('Recenziile nu au putut fi încărcate.', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument();
  });
});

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

import { QaSection } from '../QaSection';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/trasee/test',
}));

const URL_QUESTIONS = `${API_URL}/api/v1/trails/${FULL.slug}/questions`;
const URL_ME = `${API_URL}/api/v1/auth/me`;
const ME = { id: 'u-me', display_name: 'Ana Pop', locale: 'ro' };
const NOTICE =
  'Răspunsurile sunt păreri ale comunității, nu informații verificate, în afară de cele marcate.';

function author(id: string, name: string) {
  return { id, display_name: name };
}

function answer(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    author: author('u-other', 'Mihai'),
    author_badge: null,
    text: 'Da, curge tot anul.',
    created_at: '2026-08-02T08:00:00Z',
    ...overrides,
  };
}

function question(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    author: author('u-asker', 'Ioana'),
    text: 'Mai e apă la izvorul de sub cabană?',
    created_at: '2026-08-01T08:00:00Z',
    answers: [],
    ...overrides,
  };
}

function page(items: unknown[], next: string | null = null) {
  return HttpResponse.json({ items, next_cursor: next });
}

function signedIn(user: typeof ME | null = ME) {
  server.use(
    http.get(URL_ME, () =>
      user
        ? HttpResponse.json(user)
        : HttpResponse.json(
            { error: { code: 'unauthorized', message: 'x', details: {} } },
            { status: 401 },
          ),
    ),
  );
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale)}
      timeZone="Europe/Bucharest"
    >
      <QueryClientProvider client={makeQueryClient()}>
        <QaSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function errorBody(code: string, status: number) {
  return HttpResponse.json({ error: { code, message: 'x', details: {} } }, { status });
}

describe('QaSection', () => {
  it('arată titlul, avertismentul, întrebările și răspunsurile cu insignele corecte', async () => {
    signedIn(null);
    server.use(
      http.get(URL_QUESTIONS, () =>
        page([
          question('q-1', {
            answers: [
              answer('a-1', { author_badge: 'park_admin', text: 'Izvorul e curat.' }),
              answer('a-2', { author_badge: 'hut_keeper', text: 'Curge din mai.' }),
              answer('a-3', { author_badge: 'guide', text: 'Am trecut luna trecută.' }),
              answer('a-4', { text: 'Părerea mea.' }),
            ],
          }),
        ]),
      ),
    );
    renderSection();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Întrebări și răspunsuri' }),
    ).toBeInTheDocument();
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Mai e apă la izvorul de sub cabană?' }),
    ).toBeInTheDocument();
    const answers = within(screen.getByRole('list', { name: 'Răspunsuri' })).getAllByRole(
      'listitem',
    );
    expect(answers).toHaveLength(4);
    expect(
      within(answers.at(0) as HTMLElement).getByText('Răspuns de la administrația parcului'),
    ).toBeVisible();
    expect(within(answers.at(1) as HTMLElement).getByText('Răspuns de la cabană')).toBeVisible();
    expect(
      within(answers.at(2) as HTMLElement).getByText('Răspuns de la un ghid verificat'),
    ).toBeVisible();
    expect(
      within(answers.at(3) as HTMLElement).queryByText(/^Răspuns de la/),
    ).not.toBeInTheDocument();
    expect(within(answers.at(3) as HTMLElement).getByText('Părerea mea.')).toBeInTheDocument();
  });

  it('avertismentul și insignele apar și în engleză', async () => {
    signedIn(null);
    server.use(
      http.get(URL_QUESTIONS, () =>
        page([question('q-1', { answers: [answer('a-1', { author_badge: 'hut_keeper' })] })]),
      ),
    );
    renderSection('en');
    expect(await screen.findByText('Answer from the hut')).toBeVisible();
    expect(
      screen.getByText(
        'Answers are community opinions, not verified information, except those marked as such.',
      ),
    ).toBeInTheDocument();
  });

  it('pentru vizitatori arată linkul de autentificare, fără formular', async () => {
    signedIn(null);
    server.use(http.get(URL_QUESTIONS, () => page([question('q-1')])));
    renderSection();
    const link = await screen.findByRole('link', { name: /Autentifică-te/ });
    expect(link).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText('Niciun răspuns încă.')).toBeInTheDocument();
  });

  it('arată starea goală', async () => {
    signedIn(null);
    server.use(http.get(URL_QUESTIONS, () => page([])));
    renderSection();
    expect(await screen.findByText(/Nicio întrebare încă/)).toBeInTheDocument();
  });

  it('arată eroarea de încărcare și permite reîncercarea', async () => {
    signedIn(null);
    let fail = true;
    server.use(
      http.get(URL_QUESTIONS, () =>
        fail ? errorBody('internal_error', 500) : page([question('q-1')]),
      ),
    );
    renderSection();
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      'Întrebările nu au putut fi încărcate.',
    );
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    expect(await screen.findByRole('heading', { level: 3 })).toBeInTheDocument();
  });

  it('încarcă pagina următoare cu cursorul primit', async () => {
    signedIn(null);
    const cursors: Array<string | null> = [];
    server.use(
      http.get(URL_QUESTIONS, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        cursors.push(cursor);
        return cursor
          ? page([question('q-2', { text: 'A doua întrebare, pe pagina doi.' })])
          : page([question('q-1')], 'cursor-1');
      }),
    );
    renderSection();
    await userEvent.click(await screen.findByRole('button', { name: 'Mai multe întrebări' }));
    expect(await screen.findByText('A doua întrebare, pe pagina doi.')).toBeInTheDocument();
    expect(cursors).toEqual([null, 'cursor-1']);
    expect(screen.queryByRole('button', { name: 'Mai multe întrebări' })).not.toBeInTheDocument();
  });

  it('trimite întrebarea și reîncarcă lista', async () => {
    signedIn();
    const items: unknown[] = [];
    let body: unknown = null;
    server.use(
      http.get(URL_QUESTIONS, () => page([...items])),
      http.post(URL_QUESTIONS, async ({ request }) => {
        body = await request.json();
        const created = question('q-new', {
          author: author(ME.id, ME.display_name),
          text: 'Este marcajul vizibil iarna?',
        });
        items.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    renderSection();
    await userEvent.type(
      await screen.findByLabelText('Pune o întrebare'),
      '  Este marcajul vizibil iarna?  ',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Trimite întrebarea' }));
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Este marcajul vizibil iarna?' }),
    ).toBeInTheDocument();
    expect(body).toEqual({ text: 'Este marcajul vizibil iarna?' });
    expect(screen.getByLabelText('Pune o întrebare')).toHaveValue('');
  });

  it('nu trimite o întrebare prea scurtă și arată motivul', async () => {
    signedIn();
    let posted = false;
    server.use(
      http.get(URL_QUESTIONS, () => page([])),
      http.post(URL_QUESTIONS, () => {
        posted = true;
        return errorBody('validation_error', 422);
      }),
    );
    renderSection();
    await userEvent.type(await screen.findByLabelText('Pune o întrebare'), 'scurt');
    await userEvent.click(screen.getByRole('button', { name: 'Trimite întrebarea' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Întrebarea trebuie să aibă între 10 și 500 de caractere.',
    );
    expect(screen.getByLabelText('Pune o întrebare')).toHaveAttribute('aria-invalid', 'true');
    expect(posted).toBe(false);
  });

  it('arată eroarea pentru e-mail neverificat, nu un succes', async () => {
    signedIn();
    server.use(
      http.get(URL_QUESTIONS, () => page([])),
      http.post(URL_QUESTIONS, () => errorBody('email_not_verified', 403)),
    );
    renderSection();
    await userEvent.type(
      await screen.findByLabelText('Pune o întrebare'),
      'Mai e apă la izvorul de sub cabană?',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Trimite întrebarea' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Confirmă mai întâi adresa de e-mail',
    );
    expect(screen.getByLabelText('Pune o întrebare')).toHaveValue(
      'Mai e apă la izvorul de sub cabană?',
    );
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  it('arată limita zilnică', async () => {
    signedIn();
    server.use(
      http.get(URL_QUESTIONS, () => page([])),
      http.post(URL_QUESTIONS, () => errorBody('rate_limited', 429)),
    );
    renderSection();
    await userEvent.type(
      await screen.findByLabelText('Pune o întrebare'),
      'Mai e apă la izvorul de sub cabană?',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Trimite întrebarea' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('limita zilnică');
  });

  it('trimite un răspuns la o întrebare și îl arată', async () => {
    signedIn();
    const answers: unknown[] = [];
    let body: unknown = null;
    server.use(
      http.get(URL_QUESTIONS, () => page([question('q-1', { answers: [...answers] })])),
      http.post(`${API_URL}/api/v1/questions/q-1/answers`, async ({ request }) => {
        body = await request.json();
        const created = answer('a-new', {
          author: author(ME.id, ME.display_name),
          text: 'Da, am băut ieri.',
        });
        answers.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    renderSection();
    await userEvent.click(await screen.findByRole('button', { name: 'Răspunde' }));
    await userEvent.type(screen.getByLabelText('Răspunsul tău'), 'Da, am băut ieri.');
    await userEvent.click(screen.getByRole('button', { name: 'Trimite răspunsul' }));
    const list = await screen.findByRole('list', { name: 'Răspunsuri' }, { timeout: 5000 });
    expect(await within(list).findByText('Da, am băut ieri.')).toBeInTheDocument();
    expect(body).toEqual({ text: 'Da, am băut ieri.' });
    await waitFor(() => expect(screen.queryByLabelText('Răspunsul tău')).not.toBeInTheDocument());
  });

  it('autorul își șterge întrebarea după confirmare', async () => {
    signedIn();
    let deleted = false;
    server.use(
      http.get(URL_QUESTIONS, () =>
        page(deleted ? [] : [question('q-1', { author: author(ME.id, ME.display_name) })]),
      ),
      http.delete(`${API_URL}/api/v1/questions/q-1`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderSection();
    await userEvent.click(await screen.findByRole('button', { name: 'Șterge întrebarea' }));
    expect(deleted).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Da, șterge' }));
    expect(await screen.findByText(/Nicio întrebare încă/)).toBeInTheDocument();
    expect(deleted).toBe(true);
  });

  it('șterge doar propriul răspuns; la răspunsul altcuiva nu există buton de ștergere', async () => {
    signedIn();
    let deletedId: string | null = null;
    server.use(
      http.get(URL_QUESTIONS, () =>
        page([
          question('q-1', {
            answers: [
              answer('a-mine', { author: author(ME.id, ME.display_name), text: 'Al meu.' }),
              answer('a-theirs', { text: 'Al lui.' }),
            ],
          }),
        ]),
      ),
      http.delete(`${API_URL}/api/v1/answers/:id`, ({ params }) => {
        deletedId = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderSection();
    await screen.findByText('Al meu.');
    expect(screen.getAllByRole('button', { name: 'Șterge răspunsul' })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Șterge răspunsul' }));
    await userEvent.click(screen.getByRole('button', { name: 'Da, șterge' }));
    await waitFor(() => expect(deletedId).toBe('a-mine'));
  });

  it('nu folosește cuvântul „sigur” despre trasee în textele secțiunii', () => {
    for (const locale of ['ro', 'en'] as const) {
      const text = JSON.stringify(loadMessages(locale)['trail-qa']);
      expect(text).not.toMatch(/\b(sigur|safe|garantat|guaranteed)\b/i);
    }
  });
});

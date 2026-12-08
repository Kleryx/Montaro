import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { VerificationBadge } from '../VerificationBadge';

const URL_ = `${API_URL}/api/v1/trails/${FULL.slug}/verification`;

function mount(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <VerificationBadge trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function reply(body: Record<string, unknown>) {
  server.use(http.get(URL_, () => HttpResponse.json(body)));
}

const BASE = { verified_at: '2026-10-05', method: 'field', source_url: null, stale: false };

describe('VerificationBadge', () => {
  it('arată verificarea pe teren, cu data, și explicația', async () => {
    reply(BASE);
    mount();
    expect(
      await screen.findByText('Date verificate pe teren de echipa Montaro (5 octombrie 2026)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Verificarea privește datele, nu siguranța traseului.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Verificare veche/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('arată verificarea după o sursă oficială, cu linkul sursei', async () => {
    reply({
      ...BASE,
      method: 'official_source',
      source_url: 'https://www.salvamont.ro/trasee/bucegi',
    });
    mount();
    expect(
      await screen.findByText('Date verificate după o sursă oficială (5 octombrie 2026)'),
    ).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /www\.salvamont\.ro/ });
    expect(link).toHaveAttribute('href', 'https://www.salvamont.ro/trasee/bucegi');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('nu face link dintr-o sursă care nu e https', async () => {
    reply({ ...BASE, method: 'official_source', source_url: 'javascript:alert(1)' });
    mount();
    await screen.findByText(/Date verificate după o sursă oficială/);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('un traseu schimbat după verificare e marcat „Verificare veche”, cu text', async () => {
    reply({ ...BASE, stale: true });
    mount();
    expect(
      await screen.findByText('Verificare veche: traseul s-a schimbat în OSM după verificare'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Date verificate pe teren/)).toBeInTheDocument();
  });

  it('în engleză are textele englezești', async () => {
    reply({ ...BASE, stale: true });
    mount('en');
    expect(
      await screen.findByText('Data verified on the ground by the Montaro team (October 5, 2026)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Old verification: the trail changed in OSM after it was verified'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The verification covers the data, not the safety of the trail.'),
    ).toBeInTheDocument();
  });

  it('nu folosește cuvintele „sigur” sau „aprobat”', async () => {
    reply({ ...BASE, method: 'official_source', source_url: 'https://exemplu.ro/a', stale: true });
    const { container } = mount();
    await screen.findByText(/Date verificate după o sursă oficială/);
    expect(container.textContent).not.toMatch(/\b(sigur|aprobat)\b/i);
  });

  it('fără verificare (404) nu afișează nimic', async () => {
    server.use(
      http.get(URL_, () =>
        HttpResponse.json(
          { error: { code: 'verification_not_found', message: 'None.', details: {} } },
          { status: 404 },
        ),
      ),
    );
    const { container } = mount();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('când cererea eșuează, arată eroarea', async () => {
    server.use(http.get(URL_, () => HttpResponse.json({}, { status: 500 })));
    mount();
    expect(
      await screen.findByText('Starea verificării nu a putut fi încărcată.', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });
});

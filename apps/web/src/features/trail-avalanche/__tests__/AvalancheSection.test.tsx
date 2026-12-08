import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AvalancheSection } from '../AvalancheSection';

const URL_AVALANCHE = `${API_URL}/api/v1/trails/${FULL.slug}/avalanche`;

function bulletin(overrides: Record<string, unknown> = {}) {
  return {
    level_below: 2,
    level_above: 3,
    elevation_threshold_m: 1800,
    valid_from: '2026-12-07T06:00:00Z',
    valid_until: '2026-12-09T06:00:00Z',
    source_name: 'ANM',
    source_url: 'https://www.meteoromania.ro/buletin',
    published_at: '2026-12-07T05:00:00Z',
    note: 'Strat de zăpadă instabil pe versanții nordici.',
    ...overrides,
  };
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      timeZone="Europe/Bucharest"
      messages={loadMessages(locale)}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AvalancheSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('AvalancheSection', () => {
  it('arată nivelurile ca număr și text, perioada, sursa cu link, nota și textul fix', async () => {
    server.use(http.get(URL_AVALANCHE, () => HttpResponse.json({ items: [bulletin()] })));
    renderSection();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Buletin nivometeorologic' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Risc de avalanșă: nivelul 2 din 5 (scara europeană) sub 1800 m și nivelul 3 din 5 peste 1800 m',
      ),
    ).toBeInTheDocument();
    const levels = screen.getByRole('list', { name: 'Nivelurile din buletin' });
    expect(within(levels).getByText('Sub 1800 m: nivelul 2 din 5, limitat')).toBeInTheDocument();
    expect(
      within(levels).getByText('Peste 1800 m: nivelul 3 din 5, considerabil'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Valabil din .*7 dec.* până la .*9 dec/)).toBeInTheDocument();
    expect(screen.getByText(/Publicat la .*7 dec/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'ANM (se deschide într-o filă nouă)' });
    expect(link).toHaveAttribute('href', 'https://www.meteoromania.ro/buletin');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/Strat de zăpadă instabil/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Informație preluată din buletinul nivometeorologic oficial. Montaro nu oferă instrucțiuni pentru deplasarea în teren avalanșos.',
      ),
    ).toBeInTheDocument();
  });

  it('în engleză folosește textele engleze și cere nota în limba paginii', async () => {
    let asked: string | null = null;
    server.use(
      http.get(URL_AVALANCHE, ({ request }) => {
        asked = new URL(request.url).searchParams.get('locale');
        return HttpResponse.json({ items: [bulletin({ note: 'Unstable snowpack.' })] });
      }),
    );
    renderSection('en');
    expect(
      await screen.findByText(
        'Avalanche risk: level 2 of 5 (European scale) below 1800 m and level 3 of 5 above 1800 m',
      ),
    ).toBeInTheDocument();
    expect(asked).toBe('en');
    expect(screen.getByText('Above 1800 m: level 3 of 5, considerable')).toBeInTheDocument();
    expect(screen.getByText(/Unstable snowpack/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Information taken from the official avalanche bulletin. Montaro does not give instructions for moving in avalanche terrain.',
      ),
    ).toBeInTheDocument();
  });

  it('fără buletin activ nu afișează nimic', async () => {
    let called = false;
    server.use(
      http.get(URL_AVALANCHE, () => {
        called = true;
        return HttpResponse.json({ items: [] });
      }),
    );
    const { container } = renderSection();
    await waitFor(() => expect(called).toBe(true));
    expect(container).toBeEmptyDOMElement();
  });

  it('nota lipsește: nu inventează text', async () => {
    server.use(
      http.get(URL_AVALANCHE, () => HttpResponse.json({ items: [bulletin({ note: null })] })),
    );
    renderSection();
    await screen.findByRole('heading', { level: 2 });
    expect(screen.queryByText('Notă din buletin:')).not.toBeInTheDocument();
  });

  it('o sursă care nu e https nu devine link', async () => {
    server.use(
      http.get(URL_AVALANCHE, () =>
        HttpResponse.json({ items: [bulletin({ source_url: 'javascript:alert(1)' })] }),
      ),
    );
    renderSection();
    await screen.findByRole('heading', { level: 2 });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText(/ANM/)).toBeInTheDocument();
  });

  it('mai multe buletine: unul sub altul, o singură dată textul fix', async () => {
    server.use(
      http.get(URL_AVALANCHE, () =>
        HttpResponse.json({
          items: [
            bulletin(),
            bulletin({ level_below: 1, level_above: 1, source_name: 'Salvamont' }),
          ],
        }),
      ),
    );
    renderSection();
    expect(await screen.findAllByRole('article')).toHaveLength(2);
    expect(screen.getAllByText(/Informație preluată din buletinul/)).toHaveLength(1);
  });

  it('o eroare se vede și se poate reîncerca, nu se ascunde ca "fără buletin"', async () => {
    let calls = 0;
    server.use(
      http.get(URL_AVALANCHE, () => {
        calls += 1;
        return calls <= 2
          ? HttpResponse.json(
              { error: { code: 'internal_error', message: 'x', details: {} } },
              { status: 500 },
            )
          : HttpResponse.json({ items: [bulletin()] });
      }),
    );
    renderSection();
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent(
      'Buletinul nivometeorologic nu a putut fi încărcat.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(await screen.findByText(/Risc de avalanșă: nivelul 2/)).toBeInTheDocument();
  });

  it('textele nu promit siguranță și nu dau instrucțiuni', async () => {
    server.use(http.get(URL_AVALANCHE, () => HttpResponse.json({ items: [bulletin()] })));
    const { container } = renderSection();
    await screen.findByRole('heading', { level: 2 });
    expect(container.textContent ?? '').not.toMatch(/\b(sigur|garantat|fără pericol)\b/i);
  });
});

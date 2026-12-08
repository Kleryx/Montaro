import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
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

import { SimilarSection } from '../SimilarSection';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const URL_SIMILAR = `${API_URL}/api/v1/trails/${FULL.slug}/similar`;

function trail(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `t-${index}`,
    slug: `traseu-${index}`,
    name: `Traseu ${index}`,
    from_name: null,
    to_name: null,
    ref: null,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red', raw: null },
    length_m: 9800,
    ascent_m: 640,
    descent_m: 640,
    duration_s: 16_200,
    effort: 2,
    sac_scale_max: 'T2',
    is_loop: false,
    start: { type: 'Point', coordinates: [25.4, 45.4] },
    bbox: null,
    areas: [{ id: 'a-1', kind: 'massif', name: 'Munții Bucegi' }],
    status: 'active',
    ...overrides,
  };
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <SimilarSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('SimilarSection', () => {
  it('arată titlul și câte un card cu link pentru fiecare traseu, în ordinea primită', async () => {
    server.use(http.get(URL_SIMILAR, () => HttpResponse.json({ items: [trail(1), trail(2)] })));
    renderSection();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Trasee asemănătoare în apropiere' }),
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Trasee asemănătoare' });
    const links = within(list).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Traseu 1', 'Traseu 2']);
    expect(links[0]).toHaveAttribute('href', '/trails/traseu-1');
    expect(within(list).getAllByText('9,8 km')).toHaveLength(2);
    expect(within(list).getAllByText('Munții Bucegi')).toHaveLength(2);
  });

  it('scrie „necunoscut” pentru valorile lipsă, nu 0', async () => {
    server.use(
      http.get(URL_SIMILAR, () =>
        HttpResponse.json({
          items: [trail(1, { length_m: null, ascent_m: null, duration_s: null, areas: [] })],
        }),
      ),
    );
    renderSection();
    await screen.findByRole('heading', { level: 2 });
    expect(screen.getAllByText('necunoscut')).toHaveLength(4);
    expect(screen.queryByText(/^0/)).not.toBeInTheDocument();
  });

  it('e ascunsă pentru o listă goală', async () => {
    let called = false;
    server.use(
      http.get(URL_SIMILAR, () => {
        called = true;
        return HttpResponse.json({ items: [] });
      }),
    );
    const { container } = renderSection();
    await vi.waitFor(() => expect(called).toBe(true));
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('arată eroarea și permite reîncercarea', async () => {
    let fail = true;
    server.use(
      http.get(URL_SIMILAR, () =>
        fail
          ? HttpResponse.json(
              { error: { code: 'internal_error', message: 'x', details: {} } },
              { status: 500 },
            )
          : HttpResponse.json({ items: [trail(1)] }),
      ),
    );
    renderSection();
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      'Traseele asemănătoare nu au putut fi încărcate.',
    );
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    expect(await screen.findByRole('link', { name: 'Traseu 1' })).toBeInTheDocument();
  });

  it('are titlul în engleză', async () => {
    server.use(http.get(URL_SIMILAR, () => HttpResponse.json({ items: [trail(1)] })));
    renderSection('en');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Similar trails nearby' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Length')).toBeInTheDocument();
  });
});

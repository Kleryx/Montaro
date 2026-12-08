import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import type { TrailDetail } from '@/features/trail-page/api';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AreaRulesSection } from '../AreaRulesSection';

const TRAIL: TrailDetail = {
  ...FULL,
  areas: [{ id: 'p1', kind: 'protected_area', name: 'Parcul Natural Bucegi' }],
};
const URL_RULES = `${API_URL}/api/v1/trails/${TRAIL.slug}/area-rules`;

const FILLED = {
  area_id: 'p1',
  name: 'Parcul Natural Bucegi',
  rules: {
    dogs: 'leashed',
    camping: 'designated_only',
    fires: 'forbidden',
    drones: 'permit_required',
    fee: 'required',
    fee_note: '10 lei pe zi',
    other_ro: 'Nu lăsa gunoaie.',
    other_en: 'Leave no trace.',
    source_url: 'https://www.parcbucegi.ro/regulament',
    verified_at: '2026-11-01T00:00:00Z',
  },
};
const EMPTY = {
  area_id: 'p2',
  name: 'Parcul Național Retezat',
  rules: {
    dogs: 'unknown',
    camping: 'unknown',
    fires: 'unknown',
    drones: 'unknown',
    fee: 'unknown',
    fee_note: null,
    other_ro: null,
    other_en: null,
    source_url: null,
    verified_at: null,
  },
};

function renderSection(trail: TrailDetail = TRAIL, locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <AreaRulesSection trail={trail} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('regulile ariilor protejate pe pagina de traseu', () => {
  it('arată fiecare regulă, sursa și data verificării', async () => {
    server.use(http.get(URL_RULES, () => HttpResponse.json({ items: [FILLED] })));
    renderSection();
    const card = await screen.findByRole('article', { name: 'Parcul Natural Bucegi' });
    expect(within(card).getByText('Permiși, doar în lesă')).toBeInTheDocument();
    expect(within(card).getByText('Doar în locuri amenajate')).toBeInTheDocument();
    expect(within(card).getByText('Interzis')).toBeInTheDocument();
    expect(within(card).getByText('Doar cu aprobare')).toBeInTheDocument();
    expect(within(card).getByText('Se plătește taxă')).toBeInTheDocument();
    expect(within(card).getByText('10 lei pe zi')).toBeInTheDocument();
    expect(within(card).getByText('Nu lăsa gunoaie.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Sursa oficială' })).toHaveAttribute(
      'href',
      'https://www.parcbucegi.ro/regulament',
    );
    expect(within(card).getByText(/Verificat la/)).toHaveTextContent('2026');
    expect(
      screen.getByText(
        'Regulile pot fi schimbate de administrația ariei. Verifică sursa înainte de plecare.',
      ),
    ).toBeInTheDocument();
  });

  it('arată „necunoscut” pentru regulile necompletate, nu o valoare inventată', async () => {
    server.use(http.get(URL_RULES, () => HttpResponse.json({ items: [EMPTY] })));
    renderSection();
    const card = await screen.findByRole('article', { name: 'Parcul Național Retezat' });
    expect(within(card).getAllByText('necunoscut')).toHaveLength(5);
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
    expect(
      within(card).getByText('Nu avem încă o sursă oficială pentru această arie.'),
    ).toBeInTheDocument();
  });

  it('câte un card pe arie', async () => {
    server.use(http.get(URL_RULES, () => HttpResponse.json({ items: [FILLED, EMPTY] })));
    renderSection();
    expect(await screen.findAllByRole('article')).toHaveLength(2);
  });

  it('în engleză folosește textul englez și valorile traduse', async () => {
    server.use(http.get(URL_RULES, () => HttpResponse.json({ items: [FILLED] })));
    renderSection(TRAIL, 'en');
    const card = await screen.findByRole('article', { name: 'Parcul Natural Bucegi' });
    expect(within(card).getByText('Allowed on a leash only')).toBeInTheDocument();
    expect(within(card).getByText('Leave no trace.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Official source' })).toBeInTheDocument();
  });

  it('nu cere nimic și nu arată nimic pentru un traseu fără arii protejate', () => {
    let called = false;
    server.use(
      http.get(URL_RULES, () => {
        called = true;
        return HttpResponse.json({ items: [] });
      }),
    );
    const { container } = renderSection(FULL);
    expect(container).toBeEmptyDOMElement();
    expect(called).toBe(false);
  });

  it('arată eroarea și permite reîncercarea', async () => {
    let fail = true;
    server.use(
      http.get(URL_RULES, () =>
        fail
          ? HttpResponse.json(
              { error: { code: 'boom', message: 'x', details: null } },
              { status: 500 },
            )
          : HttpResponse.json({ items: [FILLED] }),
      ),
    );
    renderSection();
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      'Regulile ariilor protejate nu au putut fi încărcate.',
    );
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    await waitFor(() =>
      expect(screen.getByRole('article', { name: 'Parcul Natural Bucegi' })).toBeInTheDocument(),
    );
  }, 15_000);
});

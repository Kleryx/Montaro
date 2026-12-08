import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import aiSearch from '../../../../../../packages/i18n/locales/ro/ai-search.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import explore from '../../../../../../packages/i18n/locales/ro/explore.json';
import exploreFilters from '../../../../../../packages/i18n/locales/ro/explore-filters.json';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { AiSearchPage } from '../AiSearchPage';
import { chipsOf, filtersToQuery, removeFilter } from '../filters';

const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/',
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

function trail(id: string, name: string) {
  return {
    id,
    slug: id,
    name,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red' },
    length_m: 8000,
    ascent_m: 600,
    duration_s: 10800,
    effort: 2,
    start: null,
    areas: [{ id: 'a-1', kind: 'massif', name: 'Bucegi' }],
  };
}

const AI_ANSWER = {
  filters: {
    activity: 'hiking',
    length_max: 10000,
    area_name: 'Bucegi',
    area_id: '11111111-1111-4111-8111-111111111111',
    has_water: true,
  },
  chips: [
    { field: 'length_max', value: 10000 },
    { field: 'area_name', value: 'Bucegi' },
    { field: 'has_water', value: true },
  ],
  unsupported: ['parcare gratuită'],
  results: { items: [trail('t-1', 'Bușteni – Omu')], next_cursor: null },
  provider: 'anthropic',
  model: 'test-model',
};

function mount() {
  return render(
    <NextIntlClientProvider
      locale="ro"
      messages={{
        common,
        'ai-search': aiSearch,
        explore,
        'explore-filters': exploreFilters,
      }}
    >
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AiSearchPage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function answerWith(body: JsonBodyType = AI_ANSWER) {
  const bodies: unknown[] = [];
  server.use(
    http.post(`${API_URL}/api/v1/ai-search`, async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json(body);
    }),
  );
  return bodies;
}

async function ask(text = 'traseu scurt în Bucegi cu apă') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Descrie tura pe care o cauți'), text);
  await user.click(screen.getByRole('button', { name: 'Caută' }));
  return user;
}

beforeEach(() => push.mockClear());

describe('AiSearchPage', () => {
  it('trimite întrebarea și limba, apoi arată etichetele filtrelor primite', async () => {
    const bodies = answerWith();
    mount();
    await ask();
    const chips = await screen.findByRole('list', { name: 'Ce am înțeles' });
    expect(bodies).toEqual([{ query: 'traseu scurt în Bucegi cu apă', locale: 'ro' }]);
    expect(within(chips).getByText('Lungime maximă: 10 km')).toBeInTheDocument();
    expect(within(chips).getByText('Zonă: Bucegi')).toBeInTheDocument();
    expect(within(chips).getByText('Cu apă pe traseu')).toBeInTheDocument();
    expect(within(chips).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Bușteni – Omu')).toBeInTheDocument();
  });

  it('afișează textul fix despre sursa rezultatelor', () => {
    mount();
    expect(
      screen.getByText(
        'Rezultatele vin doar din traseele din Montaro. AI-ul doar transformă întrebarea în filtre.',
      ),
    ).toBeInTheDocument();
  });

  it('afișează cerințele nesuportate', async () => {
    answerWith();
    mount();
    await ask();
    expect(await screen.findByText('Nu pot filtra după: parcare gratuită')).toBeInTheDocument();
  });

  it('eliminarea unei etichete reface lista cu API-ul obișnuit de trasee', async () => {
    answerWith();
    const urls: URL[] = [];
    server.use(
      http.get(`${API_URL}/api/v1/trails`, ({ request }) => {
        urls.push(new URL(request.url));
        return HttpResponse.json({
          items: [trail('t-2', 'Poiana Stânii – Cabana')],
          next_cursor: null,
          total_estimate: 1,
        });
      }),
    );
    mount();
    const user = await ask();
    await screen.findByText('Bușteni – Omu');
    await user.click(screen.getByRole('button', { name: 'Elimină filtrul: Cu apă pe traseu' }));
    expect(await screen.findByText('Poiana Stânii – Cabana')).toBeInTheDocument();
    expect(screen.queryByText('Cu apă pe traseu')).not.toBeInTheDocument();
    expect(urls).toHaveLength(1);
    expect(urls[0]?.searchParams.get('length_max')).toBe('10000');
    expect(urls[0]?.searchParams.get('area_id')).toBe(AI_ANSWER.filters.area_id);
    expect(urls[0]?.searchParams.has('has_water')).toBe(false);
  });

  it('editarea unei etichete numerice trimite valoarea nouă', async () => {
    answerWith();
    const urls: URL[] = [];
    server.use(
      http.get(`${API_URL}/api/v1/trails`, ({ request }) => {
        urls.push(new URL(request.url));
        return HttpResponse.json({ items: [], next_cursor: null, total_estimate: 0 });
      }),
    );
    mount();
    const user = await ask();
    await screen.findByText('Bușteni – Omu');
    await user.click(
      screen.getByRole('button', { name: 'Editează filtrul: Lungime maximă: 10 km' }),
    );
    const field = screen.getByLabelText('Lungime maximă: 10 km');
    await user.clear(field);
    await user.type(field, '6');
    await user.click(screen.getByRole('button', { name: 'Aplică' }));
    await waitFor(() => expect(urls).toHaveLength(1));
    expect(urls[0]?.searchParams.get('length_max')).toBe('6000');
    expect(await screen.findByText('Lungime maximă: 6 km')).toBeInTheDocument();
    expect(screen.getByText(/Niciun traseu din Montaro/)).toBeInTheDocument();
  });

  it('503 provider_not_configured duce la căutarea obișnuită', async () => {
    server.use(
      http.post(`${API_URL}/api/v1/ai-search`, () =>
        HttpResponse.json(
          { error: { code: 'provider_not_configured', message: 'No key.', details: {} } },
          { status: 503 },
        ),
      ),
    );
    mount();
    await ask('traseu ușor în Retezat');
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        `/search?q=${encodeURIComponent('traseu ușor în Retezat')}&notice=ai-unavailable`,
      ),
    );
  });

  it.each([
    [502, 'provider_unavailable', 'Serviciul de căutare AI nu răspunde acum'],
    [429, 'rate_limited', 'Ai făcut prea multe căutări AI'],
  ])('eroarea %i arată un mesaj clar, nu un succes fals', async (status, code, text) => {
    server.use(
      http.post(`${API_URL}/api/v1/ai-search`, () =>
        HttpResponse.json({ error: { code, message: 'x', details: {} } }, { status }),
      ),
    );
    mount();
    await ask();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByRole('list', { name: 'Ce am înțeles' })).not.toBeInTheDocument();
  });

  it('un exemplu completează câmpul, iar butonul e oprit sub 3 caractere', async () => {
    mount();
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Caută' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Tură în buclă în Retezat/ }));
    expect(screen.getByLabelText('Descrie tura pe care o cauți')).toHaveValue(
      'Tură în buclă în Retezat, de cel mult 6 ore',
    );
    expect(screen.getByRole('button', { name: 'Caută' })).toBeEnabled();
  });
});

describe('filtrele', () => {
  it('chipsOf sare peste activitatea implicită și valorile goale', () => {
    expect(
      chipsOf({ activity: 'hiking', has_hut: false, effort: [], length_max: 5000, loop: false }),
    ).toEqual([
      { field: 'length_max', value: 5000 },
      { field: 'loop', value: false },
    ]);
  });

  it('removeFilter scoate și area_id odată cu zona', () => {
    expect(
      removeFilter({ area_name: 'Bucegi', area_id: 'x', has_water: true }, 'area_name'),
    ).toEqual({
      has_water: true,
    });
  });

  it('filtersToQuery folosește doar parametrii listei de trasee', () => {
    const query = filtersToQuery({
      activity: 'mtb',
      effort: [1, 2],
      marking_color: ['red'],
      has_hut: true,
      area_name: 'Bucegi',
      area_id: 'abc',
    });
    const params = new URLSearchParams(query);
    expect(params.get('activity')).toBe('mtb');
    expect(params.getAll('effort')).toEqual(['1', '2']);
    expect(params.get('marking_color')).toBe('red');
    expect(params.get('has_hut')).toBe('true');
    expect(params.get('area_id')).toBe('abc');
    expect(params.has('area_name')).toBe(false);
  });
});

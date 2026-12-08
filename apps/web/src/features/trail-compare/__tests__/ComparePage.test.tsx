import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';
import { FULL, MINIMAL } from '@/features/trail-page/__tests__/fixtures';

import { CompareBar } from '../CompareBar';
import { ComparePage } from '../ComparePage';
import { CompareToggle } from '../CompareToggle';
import { clearCompare, MAX_COMPARE } from '../selection';

let current = new URLSearchParams();
vi.mock('next/navigation', () => ({ useSearchParams: () => current }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const OTHER = { ...FULL, id: 'b', slug: 'alt-traseu', name: 'Alt traseu', length_m: 5200 };
const THIRD = { ...FULL, id: 'c', slug: 'al-treilea', name: 'Al treilea', length_m: 7100 };

function profile(max: number) {
  return {
    direction: 'forward',
    sample_interval_m: 500,
    distances_m: [0, 500, 1000],
    elevations_m: [800, max, 900],
    parts: [{ start_index: 0, end_index: 2 }],
    ascent_m: 100,
    descent_m: 100,
    steepest: [],
  };
}

function serve(trails: Record<string, object>) {
  server.use(
    http.get(`${API_URL}/api/v1/trails/:slug/profile`, ({ params }) =>
      params.slug === MINIMAL.slug
        ? HttpResponse.json(
            { error: { code: 'profile_not_ready', message: 'x', details: {} } },
            { status: 409 },
          )
        : HttpResponse.json(profile(1200)),
    ),
    http.get(`${API_URL}/api/v1/trails/:slug`, ({ params }) => {
      const found = trails[params.slug as string];
      if (found) return HttpResponse.json(found);
      if (params.slug === 'retras') {
        return HttpResponse.json(
          { error: { code: 'trail_retired', message: 'x', details: { name: 'Traseu vechi' } } },
          { status: 410 },
        );
      }
      return HttpResponse.json(
        { error: { code: 'not_found', message: 'x', details: {} } },
        { status: 404 },
      );
    }),
  );
}

function mount(ui: ReactNode, locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        {ui}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function rowOf(label: string): HTMLElement {
  const header = screen.getByRole('rowheader', { name: label });
  const row = header.closest('tr');
  if (!row) throw new Error(`No row ${label}`);
  return row;
}

beforeEach(() => {
  current = new URLSearchParams();
  window.sessionStorage.clear();
  clearCompare();
});
afterEach(() => window.sessionStorage.clear());

describe('ComparePage', () => {
  it('afișează tabelul pentru 2 trasee', async () => {
    serve({ [FULL.slug]: FULL, [OTHER.slug]: OTHER });
    current = new URLSearchParams({ slugs: `${FULL.slug},${OTHER.slug}` });
    mount(<ComparePage />);
    expect(await screen.findByRole('columnheader', { name: FULL.name })).toBeInTheDocument();
    expect(await screen.findByRole('columnheader', { name: 'Alt traseu' })).toBeInTheDocument();
    const length = within(rowOf('Lungime')).getAllByRole('cell');
    expect(length.map((cell) => cell.textContent)).toEqual(['9,8 km', '5,2 km']);
    expect(within(rowOf('Urcare')).getAllByRole('cell')[0]).toHaveTextContent('1.100 m');
    expect(within(rowOf('Durată estimată')).getAllByRole('cell')[0]).toHaveTextContent('4 h 0 min');
    expect(within(rowOf('Efort')).getAllByRole('cell')[0]).toHaveTextContent('3 din 4');
    expect(within(rowOf('Dificultate tehnică')).getAllByRole('cell')[0]).toHaveTextContent(
      'T2 · drumeție montană',
    );
    expect(within(rowOf('Marcaj')).getAllByRole('cell')[0]).toHaveTextContent('bandă roșie');
    expect(within(rowOf('Buclă')).getAllByRole('cell')[0]).toHaveTextContent('nu');
    expect(within(rowOf('Cabane pe traseu')).getAllByRole('cell')[0]).toHaveTextContent(
      '1 loc: Cabana Exemplu',
    );
    expect(within(rowOf('Surse de apă pe traseu')).getAllByRole('cell')[0]).toHaveTextContent(
      'niciuna cunoscută',
    );
    expect(within(rowOf('Altitudine maximă')).getAllByRole('cell')[0]).toHaveTextContent('1.960 m');
  });

  it('afișează 3 trasee, cu „necunoscut” la date lipsă', async () => {
    serve({ [FULL.slug]: FULL, [MINIMAL.slug]: MINIMAL, [THIRD.slug]: THIRD });
    current = new URLSearchParams({ slugs: `${FULL.slug},${MINIMAL.slug},${THIRD.slug}` });
    mount(<ComparePage />);
    await screen.findByRole('columnheader', { name: THIRD.name });
    const cells = within(rowOf('Lungime')).getAllByRole('cell');
    expect(cells).toHaveLength(3);
    await waitFor(() => expect(cells[1]).toHaveTextContent('necunoscut'));
    expect(within(rowOf('Efort')).getAllByRole('cell')[1]).toHaveTextContent('necunoscut');
  });

  it('desenează profilele cu stiluri de linie diferite și etichete text', async () => {
    serve({ [FULL.slug]: FULL, [OTHER.slug]: OTHER, [THIRD.slug]: THIRD });
    current = new URLSearchParams({ slugs: `${FULL.slug},${OTHER.slug},${THIRD.slug}` });
    mount(<ComparePage />);
    const first = await screen.findByTestId(`profile-line-${FULL.slug}`);
    const second = await screen.findByTestId(`profile-line-${OTHER.slug}`);
    const third = await screen.findByTestId(`profile-line-${THIRD.slug}`);
    const dashes = [first, second, third].map((line) => line.getAttribute('stroke-dasharray'));
    expect(dashes[0]).toBeNull();
    expect(new Set(dashes).size).toBe(3);
    const legend = screen.getByRole('list', { name: 'Legenda liniilor' });
    expect(legend).toHaveTextContent('linie continuă');
    expect(legend).toHaveTextContent('linie întreruptă');
    expect(legend).toHaveTextContent('linie punctată');
  });

  it('marchează un traseu retras și unul negăsit', async () => {
    serve({ [FULL.slug]: FULL });
    current = new URLSearchParams({ slugs: `${FULL.slug},retras,lipsa` });
    mount(<ComparePage />);
    expect(await screen.findByText('Traseu vechi')).toBeInTheDocument();
    expect(await screen.findByText('retras')).toBeInTheDocument();
    expect(await screen.findByText('negăsit')).toBeInTheDocument();
  });

  it.each([['a'], ['a,b,c,d'], [''], ['a,a']])('arată mesajul pentru slugs=%s', (slugs) => {
    current = new URLSearchParams(slugs ? { slugs } : {});
    mount(<ComparePage />);
    expect(screen.getByRole('alert')).toHaveTextContent('cel puțin 2 și cel mult 3');
    expect(screen.getByRole('link', { name: 'Înapoi la explorare' })).toHaveAttribute('href', '/');
  });

  it('are texte în engleză', async () => {
    current = new URLSearchParams({ slugs: 'a' });
    mount(<ComparePage />, 'en');
    expect(screen.getByRole('heading', { name: 'Choose 2 or 3 trails' })).toBeInTheDocument();
  });
});

describe('Selecția pentru comparare', () => {
  function Harness() {
    return (
      <>
        {['a', 'b', 'c', 'd'].map((slug) => (
          <CompareToggle key={slug} slug={slug} name={`Traseu ${slug}`} />
        ))}
        <CompareBar />
      </>
    );
  }

  it('limitează la 3 și avertizează la al patrulea', async () => {
    const user = userEvent.setup();
    mount(<Harness />);
    expect(screen.queryByRole('link', { name: /Compară cele/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Compară traseul Traseu a' }));
    expect(screen.queryByRole('link', { name: /Compară cele/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Compară traseul Traseu b' }));
    expect(screen.getByRole('link', { name: 'Compară cele 2 trasee alese' })).toHaveAttribute(
      'href',
      '/compare?slugs=a,b',
    );
    await user.click(screen.getByRole('button', { name: 'Compară traseul Traseu c' }));
    await user.click(screen.getByRole('button', { name: 'Compară traseul Traseu d' }));
    expect(screen.getByRole('status')).toHaveTextContent(`cel mult ${MAX_COMPARE} trasee`);
    expect(screen.getByRole('button', { name: 'Compară traseul Traseu d' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(JSON.parse(window.sessionStorage.getItem('montaro.compare') ?? '[]')).toEqual([
      'a',
      'b',
      'c',
    ]);
    await user.click(screen.getByRole('button', { name: 'Compară traseul Traseu a' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

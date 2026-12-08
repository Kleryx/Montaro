import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enOnboarding from '../../../../../../packages/i18n/locales/en/onboarding.json';
import roExplore from '../../../../../../packages/i18n/locales/ro/explore.json';
import roFilters from '../../../../../../packages/i18n/locales/ro/explore-filters.json';
import roOnboarding from '../../../../../../packages/i18n/locales/ro/onboarding.json';
import roSearch from '../../../../../../packages/i18n/locales/ro/search.json';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import {
  type Answers,
  answersToFilters,
  answersToQuery,
  EMPTY_ANSWERS,
  STORAGE_KEY,
} from '../answers';
import { OnboardingPage } from '../OnboardingPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const AREA = { id: '3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f', name: 'Munții Bucegi' };

function answers(patch: Partial<Answers>): Answers {
  return { ...EMPTY_ANSWERS, ...patch };
}

describe('answersToFilters', () => {
  it('prima tură: efort 1–2, T2, fără valori necunoscute', () => {
    const f = answersToFilters(answers({ experience: 'first' }));
    expect(f.effort).toEqual([1, 2]);
    expect(f.sacMax).toBe('T2');
    expect(f.includeUnknown).toBe(false);
  });

  it('câteva ture: efort 1–3, fără alte limite', () => {
    const f = answersToFilters(answers({ experience: 'few' }));
    expect(f.effort).toEqual([1, 2, 3]);
    expect(f.sacMax).toBeNull();
    expect(f.includeUnknown).toBe(true);
  });

  it('experimentat: niciun filtru de efort sau dificultate', () => {
    const f = answersToFilters(answers({ experience: 'experienced' }));
    expect(f.effort).toEqual([]);
    expect(f.sacMax).toBeNull();
  });

  it.each([
    ['short', 3 * 3600],
    ['half', 5 * 3600],
    ['full', 8 * 3600],
  ] as const)('durata %s → duration_max %i', (duration, seconds) => {
    expect(answersToFilters(answers({ duration })).durationMax).toBe(seconds);
  });

  it('zona devine area_id, iar transportul nu schimbă filtrele', () => {
    expect(answersToFilters(answers({ area: AREA })).areaId).toBe(AREA.id);
    expect(answersToQuery(answers({ transport: 'train' }))).toBe('');
  });

  it('interogarea completă pentru prima tură de o jumătate de zi în Bucegi', () => {
    const query = new URLSearchParams(
      answersToQuery(answers({ experience: 'first', duration: 'half', area: AREA })),
    );
    expect(query.getAll('effort')).toEqual(['1', '2']);
    expect(query.get('sac_max')).toBe('T2');
    expect(query.get('include_unknown')).toBe('false');
    expect(query.get('duration_max')).toBe('18000');
    expect(query.get('area_id')).toBe(AREA.id);
  });
});

const TRAIL = {
  id: 't-1',
  slug: 'traseu-1',
  name: 'Traseu 1',
  activity: 'hiking',
  marking: { shape: 'stripe', color: 'red', raw: null },
  length_m: 5000,
  ascent_m: 300,
  duration_s: 7200,
  effort: 1,
  start: null,
  areas: [],
};

function renderPage(locale: 'ro' | 'en' = 'ro') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{
        onboarding: locale === 'ro' ? roOnboarding : enOnboarding,
        explore: roExplore,
        'explore-filters': roFilters,
        search: roSearch,
      }}
    >
      <QueryClientProvider client={client}>
        <OnboardingPage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('OnboardingPage', () => {
  beforeEach(() => window.localStorage.clear());

  it('arată textul de avertizare și cere răspunsuri înainte de sugestii', () => {
    renderPage();
    expect(
      screen.getByText(
        'Sugestiile folosesc criterii din date (durată, urcare, dificultate). Nu garantează că un traseu e potrivit sau sigur pentru tine.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Alege experiența și durata ca să vezi sugestii.')).toBeInTheDocument();
  });

  it('încarcă rezultatele cu filtrele răspunsurilor și le persistă local', async () => {
    const seen: URLSearchParams[] = [];
    server.use(
      http.get(`${API_URL}/api/v1/trails`, ({ request }) => {
        seen.push(new URL(request.url).searchParams);
        return HttpResponse.json({ items: [TRAIL], next_cursor: null, total_estimate: 1 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('radio', { name: 'Prima tură' }));
    await user.click(screen.getByRole('radio', { name: 'Jumătate de zi' }));
    await user.click(screen.getByRole('radio', { name: 'Cu trenul' }));

    expect(await screen.findByRole('link', { name: 'Traseu 1' })).toBeInTheDocument();
    const last = seen.at(-1);
    expect(last?.getAll('effort')).toEqual(['1', '2']);
    expect(last?.get('sac_max')).toBe('T2');
    expect(last?.get('duration_max')).toBe('18000');
    expect(screen.getByRole('link', { name: 'Cum ajungi cu trenul' })).toHaveAttribute(
      'href',
      '/trails/traseu-1#transit',
    );
    expect(screen.getByRole('link', { name: 'Cum citești marcajele' })).toHaveAttribute(
      'href',
      '/learn/marcaje',
    );
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({
      experience: 'first',
      duration: 'half',
      transport: 'train',
    });
  });

  it('reia răspunsurile salvate și le poate șterge', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ experience: 'few', duration: 'full', area: null, transport: 'car' }),
    );
    server.use(
      http.get(`${API_URL}/api/v1/trails`, () =>
        HttpResponse.json({ items: [], next_cursor: null, total_estimate: 0 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Câteva ture' })).toBeChecked());
    expect(screen.getByRole('radio', { name: 'O zi' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Șterge răspunsurile' }));
    expect(screen.getByRole('radio', { name: 'Câteva ture' })).not.toBeChecked();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('o eroare a API-ului se arată, nu o listă goală', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails`, () =>
        HttpResponse.json({ error: { code: 'x', message: 'x' } }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('radio', { name: 'Experimentat' }));
    await user.click(screen.getByRole('radio', { name: 'O zi' }));
    expect(
      await screen.findByText('Nu am putut încărca sugestiile. Încearcă din nou.'),
    ).toBeInTheDocument();
  });

  it('funcționează în engleză', () => {
    renderPage('en');
    expect(screen.getByRole('heading', { level: 1, name: 'Your first hike' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'My first hike' })).toBeInTheDocument();
  });
});

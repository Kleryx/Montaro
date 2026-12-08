import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { type Direction, TrailPageContext } from '@/features/trail-page/context';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { NarrativeSection } from '../NarrativeSection';

// axe-core is not a direct dependency of the app; it comes with @axe-core/playwright.
const requireFromHere = createRequire(import.meta.url);
const axe = createRequire(requireFromHere.resolve('@axe-core/playwright'))('axe-core') as {
  run: (root: Element, options: object) => Promise<{ violations: { id: string; help: string }[] }>;
};

const trail = {
  ...FULL,
  slug: 'descriere',
  from_name: 'Poiana',
  to_name: 'Cabana',
  length_m: 2000,
  pois: [],
};
const PROFILE = {
  direction: 'forward',
  sample_interval_m: 1000,
  distances_m: [0, 1000, 2000],
  elevations_m: [1000, 1100, 1050],
  parts: [{ start_index: 0, end_index: 2 }],
  ascent_m: 100,
  descent_m: 50,
  steepest: [],
};

function renderSection(locale: 'ro' | 'en' = 'ro', direction: Direction = 'forward') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <TrailPageContext.Provider
          value={{
            trail,
            direction,
            setDirection: () => undefined,
            highlightDistance: () => undefined,
            highlightedDistance: null,
          }}
        >
          <NarrativeSection trail={trail} />
        </TrailPageContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const profileUrl = `${API_URL}/api/v1/trails/descriere/profile`;

describe('NarrativeSection', () => {
  it('arată descrierea în română, ca listă ordonată', async () => {
    server.use(http.get(profileUrl, () => HttpResponse.json(PROFILE)));
    renderSection();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Descrierea traseului, pas cu pas' }),
    ).toBeInTheDocument();
    const list = await screen.findByRole('list');
    expect(list.tagName).toBe('OL');
    expect(screen.getByText('Traseul e marcat cu bandă roșie.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'De la Poiana (1.000 m) la Cabana (1.050 m): 2,0 km, urcare 100 m, coborâre 50 m.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'În total: lungime 2,0 km, urcare 100 m, coborâre 50 m, durată estimată 4 h 0 min.',
      ),
    ).toBeInTheDocument();
  });

  it('în engleză folosește aceleași date', async () => {
    server.use(http.get(profileUrl, () => HttpResponse.json(PROFILE)));
    renderSection('en');
    expect(
      await screen.findByText(
        'From Poiana (1,000 m) to Cabana (1,050 m): 2.0 km, ascent 100 m, descent 50 m.',
      ),
    ).toBeInTheDocument();
  });

  it('fără profil arată „necunoscut”, nu 0', async () => {
    server.use(
      http.get(profileUrl, () =>
        HttpResponse.json(
          { error: { code: 'profile_not_ready', message: 'x', details: {} } },
          { status: 503 },
        ),
      ),
    );
    renderSection();
    expect(
      await screen.findByText(
        'De la Poiana (altitudine necunoscută) la Cabana (altitudine necunoscută): 2,0 km, urcare necunoscută, coborâre necunoscută.',
      ),
    ).toBeInTheDocument();
  });

  it('nu are încălcări axe', async () => {
    server.use(http.get(profileUrl, () => HttpResponse.json(PROFILE)));
    renderSection();
    await screen.findByRole('list');
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

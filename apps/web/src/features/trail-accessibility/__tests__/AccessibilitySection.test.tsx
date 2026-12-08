import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AccessibilitySection } from '../AccessibilitySection';

// axe-core is not a direct dependency of the app; it comes with @axe-core/playwright.
const requireFromHere = createRequire(import.meta.url);
const axe = createRequire(requireFromHere.resolve('@axe-core/playwright'))('axe-core') as {
  run: (root: Element, options: object) => Promise<{ violations: { id: string; help: string }[] }>;
};

const trail = { ...FULL, slug: 'accesibil' };
const URL_ = `${API_URL}/api/v1/trails/accesibil`;

const KNOWN = {
  wheelchair: 'yes',
  surfaces: [
    { value: 'asphalt', length_m: 3300 },
    { value: 'unknown', length_m: 500 },
  ],
  smoothness: [{ value: 'good', length_m: 3800 }],
  max_incline_pct: 6,
  has_steps: false,
};
const UNKNOWN = {
  wheelchair: 'unknown',
  surfaces: [],
  smoothness: [],
  max_incline_pct: null,
  has_steps: null,
};

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <AccessibilitySection trail={trail} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function serve(accessibility: unknown) {
  server.use(http.get(URL_, () => HttpResponse.json({ ...FULL, accessibility })));
}

describe('AccessibilitySection', () => {
  it('arată fiecare criteriu cu lungimea pe tipuri', async () => {
    serve(KNOWN);
    renderSection();
    expect(await screen.findByText('Da, după datele OSM')).toBeInTheDocument();
    expect(screen.getByText('asfalt: 3,3 km')).toBeInTheDocument();
    expect(screen.getByText('necunoscut: 500 m')).toBeInTheDocument();
    expect(screen.getByText('bună: 3,8 km')).toBeInTheDocument();
    expect(screen.getByText('6%')).toBeInTheDocument();
    expect(screen.getByText('Fără trepte')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Datele vin din OpenStreetMap și pot fi incomplete. Verifică accesul înainte de plecare.',
      ),
    ).toBeInTheDocument();
  });

  it('afișează „necunoscut” pentru fiecare criteriu lipsă, nu 0', async () => {
    serve(UNKNOWN);
    renderSection();
    await screen.findByText('Scaun rulant');
    expect(screen.getAllByText('necunoscut')).toHaveLength(5);
    expect(screen.queryByText(/0%|0 m/)).not.toBeInTheDocument();
  });

  it('în engleză folosește „unknown” și aceleași date', async () => {
    serve(UNKNOWN);
    renderSection('en');
    await screen.findByText('Wheelchair');
    expect(screen.getAllByText('unknown')).toHaveLength(5);
    expect(
      screen.getByText(
        'The data comes from OpenStreetMap and may be incomplete. Check access before you go.',
      ),
    ).toBeInTheDocument();
  });

  it('o eroare a API-ului se vede, nu un succes fals', async () => {
    server.use(
      http.get(URL_, () =>
        HttpResponse.json({ error: { code: 'x', message: 'x', details: {} } }, { status: 500 }),
      ),
    );
    renderSection();
    expect(
      await screen.findByText('Datele de accesibilitate nu au putut fi încărcate.'),
    ).toBeInTheDocument();
  });

  it('nu are încălcări axe', async () => {
    serve(KNOWN);
    renderSection();
    await screen.findByText('Da, după datele OSM');
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

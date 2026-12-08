import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { RunningSection } from '../RunningSection';

const trail = { ...FULL, slug: 'alergare' };
const URL_ = `${API_URL}/api/v1/trails/alergare`;

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <RunningSection trail={trail} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function serve(body: Record<string, unknown>) {
  server.use(http.get(URL_, () => HttpResponse.json({ ...FULL, ...body })));
}

describe('RunningSection', () => {
  it('arată durata, „estimare orientativă” și ritmul mediu', async () => {
    serve({ length_m: 10_000, duration_running_s: 7200 });
    renderSection();
    expect(
      await screen.findByText(
        'Alergare: ~2 h 0 min (estimare orientativă), ritm mediu 12:00 min/km',
      ),
    ).toBeInTheDocument();
  });

  it('în engleză are textele în engleză', async () => {
    serve({ length_m: 10_000, duration_running_s: 3600 });
    renderSection('en');
    expect(
      await screen.findByText('Running: ~1 h 0 min (rough estimate), average pace 6:00 min/km'),
    ).toBeInTheDocument();
  });

  it('nu apare fără valoare', async () => {
    serve({ duration_running_s: null });
    const { container } = renderSection();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByText(/Alergare/)).not.toBeInTheDocument();
  });

  it('nu apare când API-ul dă eroare', async () => {
    server.use(
      http.get(URL_, () =>
        HttpResponse.json({ error: { code: 'x', message: 'x', details: {} } }, { status: 500 }),
      ),
    );
    const { container } = renderSection();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import type { Direction } from '@/features/trail-page/context';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { totalLength } from '../nearest';
import { ProfilePhotos } from '../ProfilePhotos';

vi.mock('@/features/flag-content/FlagButton', () => ({
  FlagButton: () => <button type="button">Raportează</button>,
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// A straight west-east line at latitude 45 (about 7.9 km long).
const LAT = 45;
const LON0 = 25;
const M_PER_DEG_LAT = (Math.PI / 180) * 6_371_008.8;
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((LAT * Math.PI) / 180);
const coordinates: [number, number][][] = [
  [
    [LON0, LAT],
    [LON0 + 0.1, LAT],
  ],
];
const trail = {
  ...FULL,
  id: 'trail-1',
  geometry: { type: 'MultiLineString' as const, coordinates },
};
const LENGTH = totalLength(coordinates);

/** A location `km` kilometres along the line and `offsetM` metres north of it. */
function at(km: number, offsetM = 10) {
  return { lon: LON0 + (km * 1000) / M_PER_DEG_LON, lat: LAT + offsetM / M_PER_DEG_LAT };
}

function photo(id: string, location: { lon: number; lat: number } | null, extra = {}) {
  return {
    id,
    status: 'visible',
    urls: {
      thumb_400: `https://img.montaro.test/${id}-400.webp`,
      medium_1024: `https://img.montaro.test/${id}-1024.webp`,
      large_2048: `https://img.montaro.test/${id}-2048.webp`,
    },
    caption: null,
    alt_text: `Alt ${id}`,
    author: { id: 'u1', display_name: 'Radu' },
    location,
    taken_at: '2026-08-15T09:30:00Z',
    created_at: '2026-08-16T10:00:00Z',
    ...extra,
  };
}

function renderPhotos(items: unknown[], direction: Direction = 'forward', locale = 'ro') {
  server.use(
    http.get(`${API_URL}/api/v1/photos`, () => HttpResponse.json({ items, next_cursor: null })),
  );
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale as 'ro' | 'en')}>
      <QueryClientProvider client={makeQueryClient()}>
        <ProfilePhotos trail={trail} direction={direction} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('ProfilePhotos', () => {
  it('plasează 3 fotografii la kilometrul corect, cu etichetele cerute', async () => {
    renderPhotos([photo('a', at(1)), photo('b', at(4)), photo('c', at(7))]);
    const list = await screen.findByTestId('profile-photos');
    const buttons = within(list).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Fotografie la km 1: Alt a',
      'Fotografie la km 4: Alt b',
      'Fotografie la km 7: Alt c',
    ]);
    const lefts = within(list)
      .getAllByRole('listitem')
      .map((li) => parseFloat((li as HTMLElement).style.left));
    [1000, 4000, 7000].forEach((m, i) => expect(lefts[i]).toBeCloseTo((m / LENGTH) * 100, 0));
  });

  it('ignoră fotografiile la peste 50 m, fără locație sau neaprobate', async () => {
    renderPhotos([
      photo('near', at(2, 49)),
      photo('far', at(3, 80)),
      photo('nolocation', null),
      photo('pending', at(5), { status: 'pending_review' }),
    ]);
    const list = await screen.findByTestId('profile-photos');
    const labels = within(list)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(['Fotografie la km 2: Alt near']);
  });

  it('grupează miniaturile mai apropiate de 3% din lungime, cu număr', async () => {
    // 3% of the length is about 236 m: 4 and 4.1 km group, 4.5 km does not.
    renderPhotos([photo('b', at(4)), photo('b2', at(4.1)), photo('c', at(4.5))]);
    const list = await screen.findByTestId('profile-photos');
    const buttons = within(list).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName('2 fotografii lângă km 4, prima: Alt b');
    expect(buttons[0]).toHaveTextContent('2');
    expect(buttons[1]).toHaveAccessibleName('Fotografie la km 4,5: Alt c');
  });

  it('în sens invers kilometrul se măsoară de la celălalt capăt; etichete în engleză', async () => {
    renderPhotos([photo('a', at(1))], 'reverse', 'en');
    const list = await screen.findByTestId('profile-photos');
    const expected = (LENGTH - 1000) / 1000;
    expect(within(list).getByRole('button')).toHaveAccessibleName(
      `Photo at km ${expected.toFixed(1)}: Alt a`,
    );
  });

  it('atingerea deschide vizualizatorul pe fotografia aleasă', async () => {
    renderPhotos([photo('a', at(1)), photo('b', at(4), { caption: 'Legenda b' })]);
    await userEvent.click(await screen.findByRole('button', { name: 'Fotografie la km 4: Alt b' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Legenda b')).toBeInTheDocument();
    expect(within(dialog).getByRole('img')).toHaveAttribute('alt', 'Alt b');
  });

  it('nu afișează nimic când nicio fotografie nu are locație', async () => {
    renderPhotos([photo('a', null)]);
    await vi.waitFor(() => expect(screen.queryByTestId('profile-photos')).toBeNull());
  });
});

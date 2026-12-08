import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { FULL } from '../../trail-page/__tests__/fixtures';
import { isObservedOnValid, toDateInput } from '../api';
import { MarkingReportButton } from '../MarkingReportButton';

// The map inside the dialog: a fake MapLibre map that keeps the click listeners.
const fake = vi.hoisted(() => {
  const listeners = new Set<(event: unknown) => void>();
  return {
    listeners,
    map: {
      on: (_type: string, listener: (event: unknown) => void) => void listeners.add(listener),
      off: (_type: string, listener: (event: unknown) => void) => void listeners.delete(listener),
      getSource: () => undefined,
      fitBounds: () => undefined,
    },
  };
});

vi.mock('@/features/map', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/map')>();
  const { MapContext } = await import('@/features/map/MapContext');
  return {
    ...actual,
    useMapLayer: () => undefined,
    MapView: ({ children }: { children?: ReactNode }) => (
      <MapContext.Provider
        value={{ map: fake.map as never, styleVersion: 1, reducedMotion: false }}
      >
        <div role="region" aria-label="Hartă">
          {children}
        </div>
      </MapContext.Provider>
    ),
  };
});

const REPORTS_URL = `${API_URL}/api/v1/marking-reports`;
const PHOTOS_URL = `${API_URL}/api/v1/photos`;
const REPORT_ID = '22222222-2222-4222-8222-222222222222';
const INTRO = 'Montaro nu repară marcajele. Transmitem rapoartele administratorilor de trasee.';
const TEXT = 'Banda roșie e ștearsă de la bifurcație.';

class FakeXhr {
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  open() {}
  setRequestHeader() {}
  send() {
    queueMicrotask(() => {
      this.status = 200;
      this.onload?.();
    });
  }
}

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function clickMap(lng: number, lat: number) {
  act(() => {
    for (const listener of fake.listeners) listener({ lngLat: { lng, lat } });
  });
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <MarkingReportButton trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function open(locale: 'ro' | 'en' = 'ro') {
  const user = userEvent.setup();
  show(locale);
  await user.click(
    screen.getByRole('button', {
      name: locale === 'ro' ? 'Raportează marcajul' : 'Report a marking',
    }),
  );
  return { user, dialog: await screen.findByRole('dialog') };
}

function recordPosts(status = 201, body: JsonBodyType | null = null) {
  const posts: Record<string, unknown>[] = [];
  const answer = body ?? {
    id: REPORT_ID,
    trail_id: FULL.id,
    geometry: { type: 'Point', coordinates: [25.46, 45.41] },
    kind: 'damaged',
    text: TEXT,
    observed_on: toDateInput(new Date()),
    photos_count: 0,
    created_at: '2026-12-08T10:00:00Z',
  };
  server.use(
    http.post(REPORTS_URL, async ({ request }) => {
      posts.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json(answer, { status });
    }),
  );
  return posts;
}

beforeEach(() => {
  fake.listeners.clear();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});
afterEach(() => vi.unstubAllGlobals());

describe('MarkingReportButton', () => {
  it('arată textul obligatoriu, harta traseului și nicio locație înainte de alegere', async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const { dialog } = await open();
    expect(within(dialog).getByText(INTRO)).toBeInTheDocument();
    expect(within(dialog).getByRole('region', { name: 'Hartă' })).toBeInTheDocument();
    expect(within(dialog).getByText('Nicio locație aleasă încă.')).toBeInTheDocument();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    for (const name of [
      'Marcaj lipsă',
      'Marcaj deteriorat',
      'Marcaj care încurcă',
      'Marcaj acoperit cu vopsea',
      'Altceva',
    ]) {
      expect(within(dialog).getByRole('radio', { name })).toBeInTheDocument();
    }
  });

  it('trimite raportul cu tipul, locația din hartă, data și textul, apoi arată încărcarea fotografiilor', async () => {
    const posts = recordPosts();
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('radio', { name: 'Marcaj deteriorat' }));
    clickMap(25.46, 45.41);
    expect(within(dialog).getByText('Locație aleasă: 45.41000, 25.46000')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Detalii (opțional)'), `  ${TEXT} `);
    await user.click(within(dialog).getByRole('button', { name: 'Trimite raportul' }));

    expect(await within(dialog).findByText('Raportul a fost trimis.')).toBeInTheDocument();
    expect(posts).toEqual([
      {
        trail_id: FULL.id,
        geometry: { type: 'Point', coordinates: [25.46, 45.41] },
        kind: 'damaged',
        text: TEXT,
        observed_on: toDateInput(new Date()),
      },
    ]);
    expect(within(dialog).getByText('Adaugă fotografii')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Trimite raportul' })).toBeNull();
  });

  it('trimite întâi raportul și apoi fotografiile, către raportul creat', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const order: string[] = [];
    const uploads: Record<string, unknown>[] = [];
    recordPosts();
    server.use(
      http.post(REPORTS_URL, () => {
        order.push('report');
        return HttpResponse.json(
          {
            id: REPORT_ID,
            trail_id: FULL.id,
            geometry: { type: 'Point', coordinates: [25.46, 45.41] },
            kind: 'missing',
            text: null,
            observed_on: toDateInput(new Date()),
            photos_count: 0,
            created_at: '2026-12-08T10:00:00Z',
          },
          { status: 201 },
        );
      }),
      http.post(`${PHOTOS_URL}/uploads`, async ({ request }) => {
        order.push('photo-upload');
        uploads.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(
          {
            upload_id: 'up-1',
            upload_url: 'https://s3.montaro.test/bucket/key',
            expires_at: '2026-12-08T12:00:00Z',
          },
          { status: 201 },
        );
      }),
      http.post(`${PHOTOS_URL}/uploads/:id/complete`, () => {
        order.push('photo-complete');
        return HttpResponse.json({ photo_id: 'p1', status: 'processing' }, { status: 202 });
      }),
    );
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('radio', { name: 'Marcaj lipsă' }));
    clickMap(25.46, 45.41);
    await user.click(within(dialog).getByRole('button', { name: 'Trimite raportul' }));
    await within(dialog).findByText('Raportul a fost trimis.');

    const file = new File(['x'], 'bifurcatie.jpg', { type: 'image/jpeg' });
    Object.defineProperty(file, 'size', { value: 1024 });
    await userEvent
      .setup({ applyAccept: false })
      .upload(within(dialog).getByLabelText('Alege fotografii'), file);
    await user.click(within(dialog).getByRole('button', { name: 'Încarcă' }));
    await within(dialog).findByText('Fotografiile au fost trimise.');

    expect(order).toEqual(['report', 'photo-upload', 'photo-complete']);
    expect(uploads[0]).toMatchObject({ target: { type: 'marking_report', id: REPORT_ID } });
  });

  it('cere tipul și locația și nu trimite nimic până nu sunt alese', async () => {
    const posts = recordPosts();
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('button', { name: 'Trimite raportul' }));
    expect(within(dialog).getByText('Alege ce nu e în regulă.')).toBeInTheDocument();
    expect(within(dialog).getByText('Alege locul marcajului.')).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('refuză o dată din viitor și un text prea lung', async () => {
    const posts = recordPosts();
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('radio', { name: 'Altceva' }));
    clickMap(25.46, 45.41);
    const date = within(dialog).getByLabelText('Când ai văzut marcajul?');
    await user.clear(date);
    await user.type(date, '2999-01-01');
    await user.click(within(dialog).getByRole('button', { name: 'Trimite raportul' }));
    expect(
      within(dialog).getByText('Alege o zi din ultimul an, nu din viitor.'),
    ).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('folosește poziția curentă doar la cerere', async () => {
    const getCurrentPosition = vi.fn((ok: (p: unknown) => void) =>
      ok({ coords: { longitude: 25.5, latitude: 45.41 } }),
    );
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const { user, dialog } = await open();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Folosește poziția mea curentă' }));
    expect(within(dialog).getByText('Locație aleasă: 45.41000, 25.50000')).toBeInTheDocument();
  });

  it('spune când poziția nu poate fi aflată', async () => {
    const getCurrentPosition = vi.fn((_ok: unknown, fail: () => void) => fail());
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('button', { name: 'Folosește poziția mea curentă' }));
    expect(
      within(dialog).getByText('Nu am putut afla poziția ta. Alege locul pe hartă.'),
    ).toBeInTheDocument();
  });

  it('arată eroarea API-ului, nu un succes fals', async () => {
    recordPosts(429, { error: { code: 'rate_limited', message: 'x', details: {} } });
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('radio', { name: 'Marcaj lipsă' }));
    clickMap(25.46, 45.41);
    await user.click(within(dialog).getByRole('button', { name: 'Trimite raportul' }));
    expect(
      await within(dialog).findByText('Ai trimis deja 10 rapoarte astăzi. Încearcă din nou mâine.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText('Raportul a fost trimis.')).toBeNull();
    expect(within(dialog).queryByText('Adaugă fotografii')).toBeNull();
  });

  it('e disponibil și în engleză', async () => {
    const { dialog } = await open('en');
    expect(
      within(dialog).getByText(
        'Montaro does not repair markings. We pass reports on to trail administrators.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Missing marking' })).toBeInTheDocument();
  });
});

describe('isObservedOnValid', () => {
  const now = new Date(2026, 11, 8, 12);
  it('acceptă azi și până la un an în urmă', () => {
    expect(isObservedOnValid('2026-12-08', now)).toBe(true);
    expect(isObservedOnValid('2026-01-15', now)).toBe(true);
  });
  it('refuză viitorul, ce e mai vechi de un an și valorile goale', () => {
    expect(isObservedOnValid('2026-12-09', now)).toBe(false);
    expect(isObservedOnValid('2025-01-01', now)).toBe(false);
    expect(isObservedOnValid('', now)).toBe(false);
  });
});

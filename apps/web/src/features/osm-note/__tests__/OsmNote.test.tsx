import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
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
import { isOsmNoteUrl } from '../api';
import { OsmNoteButton } from '../OsmNoteButton';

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

const NOTES_URL = `${API_URL}/api/v1/osm-notes`;
const TEXT = 'Poteca de la cabană spre Caraiman lipsește de pe hartă, după pârâu.';
const EXPLANATION =
  'Nota ajunge la comunitatea OpenStreetMap și e publică. Nu include date personale.';

function clickMap(lng: number, lat: number) {
  act(() => {
    for (const listener of fake.listeners) listener({ lngLat: { lng, lat } });
  });
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={loadMessages(locale)}>
      <QueryClientProvider client={makeQueryClient()}>
        <OsmNoteButton trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function open() {
  const user = userEvent.setup();
  show();
  await user.click(screen.getByRole('button', { name: 'Notă OpenStreetMap' }));
  return { user, dialog: await screen.findByRole('dialog') };
}

function recordPosts(
  status = 201,
  body: JsonBodyType = { note_id: 4242, url: 'https://www.openstreetmap.org/note/4242' },
) {
  const posts: unknown[] = [];
  server.use(
    http.post(NOTES_URL, async ({ request }) => {
      posts.push(await request.json());
      return HttpResponse.json(body, { status });
    }),
  );
  return posts;
}

beforeEach(() => fake.listeners.clear());
afterEach(() => vi.unstubAllGlobals());

describe('OsmNoteButton', () => {
  it('arată explicația, ca avertisment text, și harta traseului', async () => {
    const { dialog } = await open();
    expect(within(dialog).getByText(EXPLANATION)).toBeInTheDocument();
    expect(within(dialog).getByRole('region', { name: 'Hartă' })).toBeInTheDocument();
    expect(
      within(dialog).getByText('© OpenStreetMap contributors', { exact: false }),
    ).toBeVisible();
    expect(within(dialog).getByText('Nicio locație aleasă încă.')).toBeInTheDocument();
  });

  it('trimite locația aleasă pe hartă și textul, apoi arată linkul notei', async () => {
    const posts = recordPosts();
    const { user, dialog } = await open();
    clickMap(25.4567, 45.4458);
    expect(within(dialog).getByText('Locație aleasă: 45.44580, 25.45670')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Ce e greșit sau lipsește?'), `  ${TEXT} `);
    await user.click(within(dialog).getByRole('button', { name: 'Trimite nota' }));

    const link = await within(dialog).findByRole('link', { name: /Vezi nota 4242/ });
    expect(link).toHaveAttribute('href', 'https://www.openstreetmap.org/note/4242');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(posts).toEqual([{ lon: 25.4567, lat: 45.4458, text: TEXT, trail_slug: FULL.slug }]);
    expect(within(dialog).queryByRole('button', { name: 'Trimite nota' })).toBeNull();
  });

  it('folosește poziția curentă la cerere și nu o cere înainte', async () => {
    const getCurrentPosition = vi.fn((ok: (p: unknown) => void) =>
      ok({ coords: { longitude: 25.5, latitude: 45.41 } }),
    );
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const posts = recordPosts();
    const { user, dialog } = await open();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Folosește poziția mea curentă' }));
    expect(within(dialog).getByText('Locație aleasă: 45.41000, 25.50000')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Ce e greșit sau lipsește?'), TEXT);
    await user.click(within(dialog).getByRole('button', { name: 'Trimite nota' }));
    await within(dialog).findByRole('link', { name: /Vezi nota/ });
    expect(posts).toEqual([{ lon: 25.5, lat: 45.41, text: TEXT, trail_slug: FULL.slug }]);
  });

  it('spune când poziția nu poate fi aflată', async () => {
    const getCurrentPosition = vi.fn((_ok: unknown, fail: () => void) => fail());
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('button', { name: 'Folosește poziția mea curentă' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Nu am putut afla poziția ta. Alege locația pe hartă.',
    );
  });

  it('nu trimite nimic fără locație sau cu text prea scurt', async () => {
    const posts = recordPosts();
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText('Ce e greșit sau lipsește?'), 'Prea scurt');
    await user.click(within(dialog).getByRole('button', { name: 'Trimite nota' }));
    expect(within(dialog).getByText('Alege locația notei.')).toBeInTheDocument();
    expect(within(dialog).getByText('Scrie cel puțin 20 de caractere.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Ce e greșit sau lipsește?')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(posts).toEqual([]);
  });

  it.each([
    [422, 'personal_data_not_allowed', 'Textul pare să conțină o adresă de e-mail'],
    [429, 'rate_limited', 'Ai trimis deja 3 note astăzi.'],
    [403, 'email_not_verified', 'Verifică-ți adresa de e-mail'],
    [502, 'provider_unavailable', 'OpenStreetMap nu a primit nota.'],
    [503, 'provider_not_configured', 'Trimiterea notelor către OpenStreetMap este oprită'],
  ])('afișează eroarea %i %s și nu un succes fals', async (status, code, message) => {
    recordPosts(status, { error: { code, message: 'x', details: {} } });
    const { user, dialog } = await open();
    clickMap(25.4, 45.4);
    await user.type(within(dialog).getByLabelText('Ce e greșit sau lipsește?'), TEXT);
    await user.click(within(dialog).getByRole('button', { name: 'Trimite nota' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    expect(within(dialog).queryByRole('link', { name: /Vezi nota/ })).toBeNull();
    // The form stays, so the user can fix the text and try again.
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Trimite nota' })).toBeEnabled(),
    );
    expect(within(dialog).getByLabelText('Ce e greșit sau lipsește?')).toHaveValue(TEXT);
  });

  it('un răspuns neașteptat al serverului e o eroare, nu un succes', async () => {
    recordPosts(201, { note_id: 'x' });
    const { user, dialog } = await open();
    clickMap(25.4, 45.4);
    await user.type(within(dialog).getByLabelText('Ce e greșit sau lipsește?'), TEXT);
    await user.click(within(dialog).getByRole('button', { name: 'Trimite nota' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Nota nu a fost trimisă');
  });

  it('are textele și în engleză', async () => {
    const user = userEvent.setup();
    show('en');
    await user.click(screen.getByRole('button', { name: 'OpenStreetMap note' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        'The note goes to the OpenStreetMap community and is public. Do not include personal data.',
      ),
    ).toBeInTheDocument();
  });
});

describe('isOsmNoteUrl', () => {
  it('acceptă doar linkuri https către openstreetmap.org', () => {
    expect(isOsmNoteUrl('https://www.openstreetmap.org/note/1')).toBe(true);
    expect(isOsmNoteUrl('http://www.openstreetmap.org/note/1')).toBe(false);
    expect(isOsmNoteUrl('https://evil.example/note/1')).toBe(false);
    expect(isOsmNoteUrl('javascript:alert(1)')).toBe(false);
    expect(isOsmNoteUrl('nu e url')).toBe(false);
  });
});

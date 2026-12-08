import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import ro from '../../../../../../packages/i18n/locales/ro/activities.json';
import { ActivitiesList, PAGE_SIZE } from '../ActivitiesList';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => router,
}));

const api = (path: string) => `${API_URL}/api/v1${path}`;

function summary(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Tura ${id}`,
    type: 'hiking',
    started_at: '2026-07-10T06:00:00Z',
    distance_m: 10000,
    moving_time_s: 3 * 3600,
    elapsed_time_s: 4 * 3600,
    ascent_m: 800,
    descent_m: 800,
    max_ele_m: 2000,
    visibility: 'private',
    source: 'recorded',
    ...overrides,
  };
}

function renderList() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ activities: ro }} timeZone="Europe/Bucharest">
      <QueryClientProvider client={makeQueryClient()}>
        <ActivitiesList />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function tiles() {
  return within(screen.getByTestId('activities-totals'));
}

beforeEach(() => {
  router.replace.mockReset();
  router.push.mockReset();
});

describe('ActivitiesList', () => {
  it('reads every page and totals the whole filtered period', async () => {
    const requests: URLSearchParams[] = [];
    server.use(
      http.get(api('/activities'), ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);
        if (params.get('cursor') === 'c2') {
          return HttpResponse.json({
            items: [summary('c', { distance_m: 500, moving_time_s: 1800, ascent_m: 50 })],
            next_cursor: null,
          });
        }
        return HttpResponse.json({ items: [summary('a'), summary('b')], next_cursor: 'c2' });
      }),
    );
    renderList();

    await waitFor(() => expect(tiles().getByText('3')).toBeInTheDocument());
    // 10 + 10 + 0.5 km, 3 h + 3 h + 30 min, 800 + 800 + 50 m.
    expect(tiles().getByText('20,5')).toBeInTheDocument();
    expect(tiles().getByText('6 h 30 min')).toBeInTheDocument();
    expect(tiles().getByText('1.650')).toBeInTheDocument();
    expect(requests).toHaveLength(2);
    expect(requests[1]?.get('cursor')).toBe('c2');
    const items = within(screen.getByTestId('activities-list')).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0] as HTMLElement).getByRole('link', { name: 'Tura a' })).toHaveAttribute(
      'href',
      '/activities/a',
    );
  });

  it('sends the year and type filters and shows the filtered totals', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(api('/activities'), ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get('year') === '2025' && params.get('type') === 'running') {
          return HttpResponse.json({
            items: [summary('r', { type: 'running', distance_m: 7000, ascent_m: 100 })],
            next_cursor: null,
          });
        }
        return HttpResponse.json({ items: [summary('a'), summary('b')], next_cursor: null });
      }),
    );
    renderList();
    await waitFor(() => expect(tiles().getByText('2')).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText('An'), '2025');
    await user.selectOptions(screen.getByLabelText('Tip'), 'running');

    await waitFor(() => expect(tiles().getByText('1')).toBeInTheDocument());
    expect(tiles().getByText('7,0')).toBeInTheDocument();
    expect(tiles().getByText('100')).toBeInTheDocument();
    expect(within(screen.getByTestId('activities-list')).getByText(/Alergare/)).toBeInTheDocument();
  });

  it('shows unknown totals as "necunoscut" and says they are partial', async () => {
    server.use(
      http.get(api('/activities'), () =>
        HttpResponse.json({
          items: [summary('a', { ascent_m: null }), summary('b', { ascent_m: null })],
          next_cursor: null,
        }),
      ),
    );
    renderList();
    await waitFor(() => expect(tiles().getByText('necunoscut')).toBeInTheDocument());
    expect(screen.getByText(ro.totals.partial)).toBeInTheDocument();
  });

  it('pages the list on screen', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: PAGE_SIZE + 5 }, (_, i) => summary(String(i)));
    server.use(
      http.get(api('/activities'), () => HttpResponse.json({ items: many, next_cursor: null })),
    );
    renderList();
    const list = await screen.findByTestId('activities-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(PAGE_SIZE);
    await user.click(screen.getByRole('button', { name: 'Arată mai multe' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(PAGE_SIZE + 5);
    expect(screen.queryByRole('button', { name: 'Arată mai multe' })).not.toBeInTheDocument();
  });

  it('sends anonymous visitors to log in', async () => {
    server.use(
      http.get(api('/activities'), () =>
        HttpResponse.json({ error: { code: 'unauthorized', message: 'no' } }, { status: 401 }),
      ),
    );
    renderList();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?next=/activities'));
  });

  it('shows an error instead of an empty list when loading fails', async () => {
    server.use(
      http.get(api('/activities'), () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    renderList();
    expect(await screen.findByText(ro.list.loadFailed, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText(ro.list.empty)).not.toBeInTheDocument();
  });
});

describe('import', () => {
  function serveEmpty() {
    server.use(
      http.get(api('/activities'), () => HttpResponse.json({ items: [], next_cursor: null })),
    );
  }

  async function upload(name = 'tura.gpx') {
    const user = userEvent.setup();
    renderList();
    await screen.findByText(ro.list.empty);
    await user.upload(screen.getByLabelText(ro.import.label), new File(['x'], name));
  }

  it.each([
    [422, 'invalid_file', ro.import.errors.invalid_file],
    [422, 'missing_timestamps', ro.import.errors.missing_timestamps],
    [413, 'file_too_large', ro.import.errors.file_too_large],
  ])('%s %s has its own message', async (status, code, message) => {
    serveEmpty();
    server.use(
      http.post(api('/activities/import'), () =>
        HttpResponse.json({ error: { code, message: code } }, { status }),
      ),
    );
    await upload();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('a 413 from a proxy without a JSON body still says the file is too large', async () => {
    serveEmpty();
    server.use(
      http.post(api('/activities/import'), () => new HttpResponse('Too large', { status: 413 })),
    );
    await upload();
    expect(await screen.findByText(ro.import.errors.file_too_large)).toBeInTheDocument();
  });

  it('a duplicate links to the activity already imported', async () => {
    serveEmpty();
    server.use(
      http.post(api('/activities/import'), () =>
        HttpResponse.json(
          {
            error: {
              code: 'duplicate_activity',
              message: 'dup',
              details: { activity_id: 'old-1' },
            },
          },
          { status: 409 },
        ),
      ),
    );
    await upload();
    expect(await screen.findByText(ro.import.errors.duplicate)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: ro.import.openDuplicate })).toHaveAttribute(
      'href',
      '/activities/old-1',
    );
  });

  it('opens the imported activity', async () => {
    serveEmpty();
    server.use(
      http.post(api('/activities/import'), () =>
        HttpResponse.json(
          {
            ...summary('new-1', { source: 'gpx' }),
            geometry: {
              type: 'LineString',
              coordinates: [
                [25.5, 45.4],
                [25.51, 45.41],
              ],
            },
            profile: { distances_m: [0, 1000], elevations_m: [900, 950] },
            splits: [],
            trail: null,
            elevation_source: 'dem',
            notes: null,
          },
          { status: 201 },
        ),
      ),
    );
    await upload();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/activities/new-1'));
  });
});

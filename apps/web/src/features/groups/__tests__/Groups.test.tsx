import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import en from '../../../../../../packages/i18n/locales/en/groups.json';
import mapMessages from '../../../../../../packages/i18n/locales/ro/map.json';
import ro from '../../../../../../packages/i18n/locales/ro/groups.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { FakeMap } from '../../map/__tests__/fakeMaplibre';
import { configHandler } from '../../map/__tests__/helpers';
import { boundsOf, mapData } from '../GroupMap';
import { GroupDetail } from '../GroupDetail';
import { GroupForm } from '../GroupForm';
import { GroupsPage } from '../GroupsPage';
import { JoinGroup } from '../JoinGroup';
import { parseCoordinate, validateCheckpoints, validateGroup } from '../form';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => router,
  usePathname: () => '/groups',
}));

/** The fake map with the camera and source calls the groups map uses. */
class GroupFakeMap extends FakeMap {
  data = new globalThis.Map<string, { features: Array<Record<string, unknown>> }>();
  fitted: unknown[] = [];

  override addSource(id: string, source: unknown): this {
    super.addSource(id, source);
    this.data.set(id, (source as { data: { features: [] } }).data);
    return this;
  }

  override getSource(id: string): unknown {
    return super.getSource(id)
      ? { setData: (data: { features: [] }) => this.data.set(id, data) }
      : undefined;
  }

  fitBounds(bounds: unknown): this {
    this.fitted.push(bounds);
    return this;
  }
}
vi.mock('maplibre-gl', () => ({ Map: GroupFakeMap, default: { Map: GroupFakeMap } }));
vi.mock('../../map/webgl', () => ({ hasWebGL: vi.fn(() => true) }));

const api = (path: string) => `${API_URL}/api/v1${path}`;

function show(ui: ReactElement, messages: Record<string, unknown> = ro, locale = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ groups: messages, common, map: mapMessages }}
    >
      <QueryClientProvider client={makeQueryClient()}>{ui}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const ME = { id: 'u1', display_name: 'Ana', locale: 'ro' };
const GROUP = {
  id: 'g1',
  name: 'Tura de toamnă',
  start_at: '2026-10-10T05:00:00Z',
  meeting_point: { lon: 25.45, lat: 45.4, label: 'Parcarea Gării' },
  notes: 'Luăm pauză la cabană.',
  plan: null,
  trail: {
    id: 't1',
    name: 'Bușteni – Omu',
    geometry: {
      type: 'LineString',
      coordinates: [
        [25.45, 45.4],
        [25.46, 45.42],
      ],
    },
  },
  members: [
    { user_id: 'u1', display_name: 'Ana', role: 'organizer', rsvp: 'going' },
    { user_id: 'u2', display_name: 'Mihai', role: 'member', rsvp: null },
  ],
  checkpoints: [
    { id: 'c2', name: 'Cabana', lon: 25.46, lat: 45.42, order: 1 },
    { id: 'c1', name: 'Poiana', lon: 25.45, lat: 45.41, order: 0 },
  ],
};

function loggedInAs(user: typeof ME | null) {
  server.use(
    http.get(api('/auth/me'), () =>
      user
        ? HttpResponse.json(user)
        : HttpResponse.json(
            { error: { code: 'unauthorized', message: '', details: {} } },
            { status: 401 },
          ),
    ),
    configHandler(),
  );
}
function groupReturns(group: JsonBodyType) {
  server.use(http.get(api('/groups/g1'), () => HttpResponse.json(group)));
}
const asMember = {
  ...GROUP,
  members: [
    { user_id: 'u1', display_name: 'Ana', role: 'member', rsvp: 'maybe' },
    { user_id: 'u2', display_name: 'Mihai', role: 'organizer', rsvp: 'going' },
  ],
};

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
  FakeMap.instances.length = 0;
});

describe('validation', () => {
  const base = {
    name: 'Tura',
    planId: null,
    trailId: null,
    startAt: '2026-10-10T08:00',
    hasPoint: false,
    lon: '',
    lat: '',
    label: '',
    notes: '',
  };
  it('accepts a minimal group', () => expect(validateGroup(base)).toEqual({}));
  it('checks the name, the date and the notes', () => {
    expect(validateGroup({ ...base, name: ' ' }).name).toBe('name_length');
    expect(validateGroup({ ...base, name: 'a'.repeat(81) }).name).toBe('name_length');
    expect(validateGroup({ ...base, startAt: '' }).startAt).toBe('start_required');
    expect(validateGroup({ ...base, notes: 'a'.repeat(2001) }).notes).toBe('notes_length');
    expect(validateGroup({ ...base, notes: 'a'.repeat(2000) })).toEqual({});
  });
  it('checks the meeting point only when there is one', () => {
    const point = { ...base, hasPoint: true, lon: '25,4', lat: '45.4', label: 'Gară' };
    expect(validateGroup(point)).toEqual({});
    expect(validateGroup({ ...point, lat: '95' }).lat).toBe('lat_invalid');
    expect(validateGroup({ ...point, lon: '' }).lon).toBe('lon_invalid');
    expect(validateGroup({ ...point, label: '' }).label).toBe('label_length');
  });
  it('limits checkpoints to 20 and checks each row', () => {
    const row = (i: number) => ({ key: `k${i}`, name: 'P', lon: '25', lat: '45' });
    const many = Array.from({ length: 21 }, (_, i) => row(i));
    expect(validateCheckpoints(many.slice(0, 20)).valid).toBe(true);
    expect(validateCheckpoints(many).tooMany).toBe(true);
    expect(validateCheckpoints([{ ...row(1), name: '' }]).rows['k1']?.name).toBe('name_length');
  });
  it('parses coordinates', () => {
    expect(parseCoordinate('45,5', 90)).toBe(45.5);
    expect(parseCoordinate('abc', 90)).toBeNull();
    expect(parseCoordinate('', 90)).toBeNull();
  });
});

describe('map data', () => {
  it('draws the line, the meeting point and the checkpoints and frames them', () => {
    const data = mapData({
      line: [
        [25.0, 45.0],
        [26.0, 46.0],
      ],
      meetingPoint: { lon: 27, lat: 44 },
      checkpoints: [{ lon: 25.5, lat: 45.5 }],
    });
    expect(data.features.map((f) => f.properties.kind)).toEqual(['line', 'meeting', 'checkpoint']);
    expect(boundsOf(data)).toEqual([
      [25, 44],
      [27, 46],
    ]);
    expect(boundsOf(mapData({ line: null, meetingPoint: null, checkpoints: [] }))).toBeNull();
  });
});

describe('texts', () => {
  it('has the same keys in Romanian and English and the product notice', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`))
        : [prefix];
    expect(keys(ro).sort()).toEqual(keys(en).sort());
    expect(ro.notice).toBe(
      'Montaro nu urmărește membrii grupului. Pentru siguranță, folosiți planul de tură și partajarea locației.',
    );
  });
});

describe('GroupsPage', () => {
  it('sends an anonymous visitor to log in and back', async () => {
    loggedInAs(null);
    show(<GroupsPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fgroups'));
  });

  it('lists my groups', async () => {
    loggedInAs(ME);
    server.use(http.get(api('/groups'), () => HttpResponse.json({ items: [GROUP] })));
    show(<GroupsPage />);
    const card = await screen.findByRole('article', { name: 'Tura de toamnă' });
    expect(within(card).getByText('2 membri')).toBeInTheDocument();
    expect(within(card).getByText('Bușteni – Omu')).toBeInTheDocument();
    expect(screen.getByText(ro.notice)).toBeInTheDocument();
  });

  it('shows an error instead of an empty list', async () => {
    loggedInAs(ME);
    server.use(http.get(api('/groups'), () => HttpResponse.json({}, { status: 500 })));
    show(<GroupsPage />);
    expect(await screen.findByText('Nu am putut încărca turele.')).toBeInTheDocument();
  });
});

describe('GroupForm', () => {
  it('creates a group with a meeting point and opens it', async () => {
    loggedInAs(ME);
    const bodies: unknown[] = [];
    server.use(
      http.post(api('/groups'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(GROUP, { status: 201 });
      }),
      http.get(api('/search'), () =>
        HttpResponse.json({ items: [{ type: 'trail', id: 't1', name: 'Bușteni – Omu' }] }),
      ),
    );
    const user = userEvent.setup();
    show(<GroupForm />);
    await user.type(screen.getByLabelText('Numele turei'), 'Tura de toamnă');
    await user.type(screen.getByLabelText('Data și ora plecării'), '2026-10-10T08:00');
    await user.type(screen.getByLabelText('Traseu (opțional)'), 'Omu{Enter}');
    await user.click(await screen.findByRole('button', { name: /Bușteni – Omu/ }));
    await user.type(screen.getByLabelText('Longitudine'), '25.45');
    await user.type(screen.getByLabelText('Latitudine'), '45.4');
    await user.type(screen.getByLabelText('Denumirea punctului de întâlnire'), 'Parcarea Gării');
    await user.type(screen.getByLabelText('Note (opțional)'), 'Luăm pauză');
    await user.click(screen.getByRole('button', { name: 'Creează tura' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/groups/g1'));
    expect(bodies).toEqual([
      {
        name: 'Tura de toamnă',
        plan_id: null,
        trail_id: 't1',
        start_at: new Date('2026-10-10T08:00').toISOString(),
        meeting_point: { lon: 25.45, lat: 45.4, label: 'Parcarea Gării' },
        notes: 'Luăm pauză',
      },
    ]);
  });

  it('takes the meeting point from a tap on the map', async () => {
    loggedInAs(ME);
    show(<GroupForm />);
    await waitFor(() => expect(FakeMap.instances.length).toBeGreaterThan(0));
    const map = FakeMap.last;
    act(() => map.fire('style.load'));
    await waitFor(() => expect(map.getLayer('groups-meeting')).toBeDefined());
    act(() => map.fire('click', { lngLat: { lng: 25.5, lat: 45.5 } }));
    expect(screen.getByLabelText('Longitudine')).toHaveValue('25.50000');
    expect(screen.getByLabelText('Latitudine')).toHaveValue('45.50000');
  });

  it('shows validation errors and does not send', async () => {
    const sent = vi.fn();
    server.use(http.post(api('/groups'), () => (sent(), HttpResponse.json(GROUP))));
    const user = userEvent.setup();
    show(<GroupForm />);
    await user.click(screen.getByRole('button', { name: 'Creează tura' }));
    expect(
      screen.getByText('Numele trebuie să aibă între 1 și 80 de caractere.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Alege data și ora plecării.')).toBeInTheDocument();
    expect(sent).not.toHaveBeenCalled();
  });

  it('shows the error when the server refuses', async () => {
    server.use(http.post(api('/groups'), () => HttpResponse.json({}, { status: 500 })));
    const user = userEvent.setup();
    show(<GroupForm />);
    await user.type(screen.getByLabelText('Numele turei'), 'Tura');
    await user.type(screen.getByLabelText('Data și ora plecării'), '2026-10-10T08:00');
    await user.click(screen.getByRole('button', { name: 'Creează tura' }));
    expect(await screen.findByText('Nu am putut crea tura.')).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('is available in English', async () => {
    show(<GroupForm />, en, 'en');
    expect(screen.getByRole('button', { name: 'Create the tour' })).toBeInTheDocument();
    expect(screen.getByText(en.notice)).toBeInTheDocument();
  });
});

describe('GroupDetail as organizer', () => {
  it('shows the plan, members with RSVP and the map layers', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    show(<GroupDetail id="g1" />);
    expect(await screen.findByRole('heading', { name: 'Tura de toamnă' })).toBeInTheDocument();
    expect(screen.getByText('Parcarea Gării (45.40000, 25.45000)')).toBeInTheDocument();
    expect(screen.getByText('Luăm pauză la cabană.')).toBeInTheDocument();
    expect(screen.getByTestId('member-u2')).toHaveTextContent('Mihai');
    expect(screen.getByTestId('member-u2')).toHaveTextContent('Fără răspuns');
    expect(screen.getByTestId('member-u1')).toHaveTextContent('Vine');
    // Checkpoints are listed by order, not by the order of the response.
    const list = screen.getAllByRole('list').find((l) => l.tagName === 'OL');
    expect(within(list as HTMLElement).getAllByRole('listitem')[0]).toHaveTextContent('Poiana');

    await waitFor(() => expect(FakeMap.instances.length).toBeGreaterThan(0));
    const map = FakeMap.last as GroupFakeMap;
    act(() => map.fire('style.load'));
    await waitFor(() => expect(map.fitted.length).toBeGreaterThan(0));
    const kinds = map.data
      .get('groups-data')
      ?.features.map((f) => (f.properties as { kind: string }).kind);
    expect(kinds).toEqual(['line', 'meeting', 'checkpoint', 'checkpoint']);
  });

  it('copies the invitation and shows when it expires', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    server.use(
      http.post(api('/groups/g1/invites'), () =>
        HttpResponse.json(
          {
            invite_url: 'https://montaro.test/groups/join?token=abc',
            expires_at: '2026-10-17T05:00:00Z',
          },
          { status: 201 },
        ),
      ),
    );
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    show(<GroupDetail id="g1" />);
    await user.click(await screen.findByRole('button', { name: 'Copiază invitația' }));
    expect(await screen.findByText(/Invitația a fost copiată/)).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('https://montaro.test/groups/join?token=abc');
    expect(screen.getByLabelText('Linkul invitației')).toHaveValue(
      'https://montaro.test/groups/join?token=abc',
    );
  });

  it('does not claim a copy when the clipboard fails', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    server.use(
      http.post(api('/groups/g1/invites'), () =>
        HttpResponse.json(
          { invite_url: 'https://montaro.test/j?token=a', expires_at: '2026-10-17T05:00:00Z' },
          { status: 201 },
        ),
      ),
    );
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    show(<GroupDetail id="g1" />);
    await user.click(await screen.findByRole('button', { name: 'Copiază invitația' }));
    expect(await screen.findByText(/Nu am putut copia automat/)).toBeInTheDocument();
    expect(screen.queryByText(/Invitația a fost copiată/)).not.toBeInTheDocument();
  });

  it('saves the checkpoints in the edited order', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    const bodies: unknown[] = [];
    server.use(
      http.put(api('/groups/g1/checkpoints'), async ({ request }) => {
        bodies.push(await request.json());
        // The refetched group has new checkpoint ids: the confirmation must survive it.
        server.use(
          http.get(api('/groups/g1'), () =>
            HttpResponse.json({
              ...GROUP,
              checkpoints: [{ id: 'n1', name: 'Cabana', lon: 25.46, lat: 45.42, order: 0 }],
            }),
          ),
        );
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    show(<GroupDetail id="g1" />);
    await user.click(await screen.findByRole('button', { name: 'Mai jos, punctul 1' }));
    await user.click(screen.getByRole('button', { name: 'Adaugă punct de control' }));
    await user.type(screen.getByLabelText('Numele punctului 3'), 'Vârf');
    await user.type(screen.getByLabelText('Longitudine, punctul 3'), '25.5');
    await user.type(screen.getByLabelText('Latitudine, punctul 3'), '45.5');
    await user.click(screen.getByRole('button', { name: 'Salvează punctele' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      checkpoints: [
        { name: 'Cabana', lon: 25.46, lat: 45.42 },
        { name: 'Poiana', lon: 25.45, lat: 45.41 },
        { name: 'Vârf', lon: 25.5, lat: 45.5 },
      ],
    });
    expect(await screen.findByText('Punctele de control au fost salvate.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText('Cabana (45.42000, 25.46000)')).toBeInTheDocument(),
    );
    expect(screen.getByText('Punctele de control au fost salvate.')).toBeInTheDocument();
  });

  it('does not send invalid checkpoints and stops at 20', async () => {
    loggedInAs(ME);
    groupReturns({
      ...GROUP,
      checkpoints: Array.from({ length: 20 }, (_, i) => ({
        id: `c${i}`,
        name: `P${i}`,
        lon: 25,
        lat: 45,
        order: i,
      })),
    });
    const sent = vi.fn();
    server.use(http.put(api('/groups/g1/checkpoints'), () => (sent(), HttpResponse.json({}))));
    const user = userEvent.setup();
    show(<GroupDetail id="g1" />);
    expect(await screen.findByRole('button', { name: 'Adaugă punct de control' })).toBeDisabled();
    await user.clear(screen.getByLabelText('Numele punctului 1'));
    await user.click(screen.getByRole('button', { name: 'Salvează punctele' }));
    expect(
      screen.getByText('Numele trebuie să aibă între 1 și 80 de caractere.'),
    ).toBeInTheDocument();
    expect(sent).not.toHaveBeenCalled();
  });

  it('takes a roll call with present and absent members and lists it', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    const bodies: Array<Record<string, unknown>> = [];
    server.use(
      http.post(api('/groups/g1/roll-calls'), async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    show(<GroupDetail id="g1" />);
    await screen.findByRole('heading', { name: 'Apel nou' });
    await user.selectOptions(screen.getByLabelText('Punctul de control'), 'c1');
    await user.click(within(screen.getByRole('group', { name: 'Ana' })).getByLabelText('Prezent'));
    await user.click(within(screen.getByRole('group', { name: 'Mihai' })).getByLabelText('Absent'));
    await user.click(screen.getByRole('button', { name: 'Salvează apelul' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      checkpoint_id: 'c1',
      present_user_ids: ['u1'],
      absent_user_ids: ['u2'],
    });
    expect(typeof bodies[0]?.['taken_at']).toBe('string');
    expect(await screen.findByText('Prezenți: Ana')).toBeInTheDocument();
    expect(screen.getByText('Absenți: Mihai')).toBeInTheDocument();
  });

  it('asks for a checkpoint and a mark before sending a roll call', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    const user = userEvent.setup();
    show(<GroupDetail id="g1" />);
    await user.click(await screen.findByRole('button', { name: 'Salvează apelul' }));
    expect(screen.getByText('Alege punctul de control.')).toBeInTheDocument();
  });

  it('deletes the group after a confirmation', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    const deleted = vi.fn();
    server.use(
      http.delete(api('/groups/g1'), () => (deleted(), new HttpResponse(null, { status: 204 }))),
    );
    const user = userEvent.setup();
    show(<GroupDetail id="g1" />);
    await user.click(await screen.findByRole('button', { name: 'Șterge tura' }));
    expect(deleted).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Da, șterge tura' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/groups'));
    expect(deleted).toHaveBeenCalled();
  });

  it('removes a member', async () => {
    loggedInAs(ME);
    groupReturns(GROUP);
    const removed = vi.fn();
    server.use(
      http.delete(
        api('/groups/g1/members/u2'),
        () => (removed(), new HttpResponse(null, { status: 204 })),
      ),
    );
    const user = userEvent.setup();
    show(<GroupDetail id="g1" />);
    await user.click(await screen.findByRole('button', { name: 'Scoate pe Mihai' }));
    await waitFor(() => expect(removed).toHaveBeenCalled());
  });
});

describe('GroupDetail as member', () => {
  it('has no checkpoint editor, invitation, roll call form or delete', async () => {
    loggedInAs(ME);
    groupReturns(asMember);
    show(<GroupDetail id="g1" />);
    await screen.findByRole('heading', { name: 'Tura de toamnă' });
    expect(screen.queryByRole('heading', { name: 'Editează punctele de control' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copiază invitația' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvează apelul' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Șterge tura' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Scoate pe/ })).toBeNull();
    // The checkpoints and the roll call history are still readable.
    expect(screen.getByText('Cabana (45.42000, 25.46000)')).toBeInTheDocument();
    expect(screen.getByText('Nu s-a făcut niciun apel.')).toBeInTheDocument();
  });

  it('sets the RSVP and can leave the group', async () => {
    loggedInAs(ME);
    groupReturns(asMember);
    const rsvps: unknown[] = [];
    const left = vi.fn();
    server.use(
      http.post(api('/groups/g1/rsvp'), async ({ request }) => {
        rsvps.push(await request.json());
        return HttpResponse.json({});
      }),
      http.delete(
        api('/groups/g1/members/u1'),
        () => (left(), new HttpResponse(null, { status: 204 })),
      ),
    );
    const user = userEvent.setup();
    show(<GroupDetail id="g1" />);
    expect(await screen.findByRole('button', { name: 'Poate' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Vin' }));
    await waitFor(() => expect(rsvps).toEqual([{ status: 'going' }]));
    await user.click(screen.getByRole('button', { name: 'Părăsește tura' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/groups'));
    expect(left).toHaveBeenCalled();
  });

  it('shows the history sent by the API with member names', async () => {
    loggedInAs(ME);
    groupReturns({
      ...asMember,
      roll_calls: [
        {
          id: 'r1',
          checkpoint_id: 'c1',
          taken_at: '2026-10-10T07:00:00Z',
          present_user_ids: ['u1'],
          absent_user_ids: [],
        },
      ],
    });
    show(<GroupDetail id="g1" />);
    expect(await screen.findByText('Prezenți: Ana')).toBeInTheDocument();
    expect(screen.getByText('Absenți: nimeni')).toBeInTheDocument();
  });

  it('says so when the person is not a member', async () => {
    loggedInAs(ME);
    server.use(
      http.get(api('/groups/g1'), () =>
        HttpResponse.json(
          { error: { code: 'not_a_member', message: '', details: {} } },
          { status: 403 },
        ),
      ),
    );
    show(<GroupDetail id="g1" />);
    expect(await screen.findByText('Nu ești membru al acestei ture.')).toBeInTheDocument();
  });

  it('shows an error when the group cannot be loaded', async () => {
    loggedInAs(ME);
    server.use(http.get(api('/groups/g1'), () => HttpResponse.json({}, { status: 500 })));
    show(<GroupDetail id="g1" />);
    expect(await screen.findByText('Nu am putut încărca tura.')).toBeInTheDocument();
  });
});

describe('JoinGroup', () => {
  it('joins only after the person presses the button, then opens the group', async () => {
    loggedInAs(ME);
    const bodies: unknown[] = [];
    server.use(
      http.post(api('/groups/join'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(GROUP);
      }),
    );
    const user = userEvent.setup();
    show(<JoinGroup token="abc" />);
    const button = await screen.findByRole('button', { name: 'Alătură-te turei' });
    expect(bodies).toHaveLength(0);
    await user.click(button);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/groups/g1'));
    expect(bodies).toEqual([{ token: 'abc' }]);
  });

  it('keeps the token when sending an anonymous visitor to log in', async () => {
    loggedInAs(null);
    show(<JoinGroup token="a b" />);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        `/login?next=${encodeURIComponent('/groups/join?token=a%20b')}`,
      ),
    );
  });

  it.each([
    [410, 'invite_expired', 'Invitația a expirat. Cere organizatorului una nouă.'],
    [422, 'group_full', 'Tura are deja numărul maxim de 50 de membri.'],
    [404, 'not_found', 'Invitația nu este validă.'],
    [500, 'internal', 'Nu te-am putut adăuga la tură. Încearcă din nou.'],
  ])('shows the error for %s %s', async (status, code, text) => {
    loggedInAs(ME);
    server.use(
      http.post(api('/groups/join'), () =>
        HttpResponse.json({ error: { code, message: '', details: {} } }, { status }),
      ),
    );
    const user = userEvent.setup();
    show(<JoinGroup token="old" />);
    await user.click(await screen.findByRole('button', { name: 'Alătură-te turei' }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    if (status < 500) expect(screen.queryByRole('button', { name: 'Alătură-te turei' })).toBeNull();
  });

  it('refuses a link without a token', async () => {
    loggedInAs(ME);
    show(<JoinGroup token={null} />);
    expect(await screen.findByText('Invitația nu este validă.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alătură-te turei' })).toBeNull();
  });
});

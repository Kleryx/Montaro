import { expect, type Page, test } from '@playwright/test';

interface Member {
  user_id: string;
  display_name: string;
  role: 'organizer' | 'member';
  rsvp: string | null;
}

const ANA = { id: 'u1', display_name: 'Ana', locale: 'ro' };
const MIHAI = { id: 'u2', display_name: 'Mihai', locale: 'ro' };

/** Simulated API holding one group; `state.me` is who is signed in (null: anonymous). */
async function mockApi(page: Page) {
  const state = {
    me: ANA as typeof ANA | null,
    group: null as null | {
      id: string;
      name: string;
      start_at: string;
      meeting_point: unknown;
      notes: string;
      plan: null;
      trail: unknown;
      members: Member[];
      checkpoints: Array<{ id: string; name: string; lon: number; lat: number; order: number }>;
      roll_calls: unknown[];
    },
    rollCalls: [] as unknown[],
  };
  const error = (code: string, status: number) => ({
    status,
    json: { error: { code, message: code, details: {} } },
  });

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    const body = request.postData() ? (request.postDataJSON() as Record<string, unknown>) : {};

    if (path === '/auth/me')
      return state.me
        ? route.fulfill({ json: state.me })
        : route.fulfill(error('unauthorized', 401));
    if (path === '/search') {
      return route.fulfill({
        json: { items: [{ type: 'trail', id: 't1', name: 'Bușteni – Omu', subtitle: null }] },
      });
    }
    if (path === '/groups' && method === 'POST') {
      state.group = {
        id: 'g1',
        name: String(body['name']),
        start_at: String(body['start_at']),
        meeting_point: body['meeting_point'],
        notes: String(body['notes']),
        plan: null,
        trail: { id: 't1', name: 'Bușteni – Omu' },
        members: [{ user_id: 'u1', display_name: 'Ana', role: 'organizer', rsvp: 'going' }],
        checkpoints: [],
        roll_calls: [],
      };
      return route.fulfill({ status: 201, json: state.group });
    }
    if (path === '/groups' && method === 'GET') {
      return route.fulfill({ json: { items: state.group ? [state.group] : [] } });
    }
    const group = state.group;
    if (!group) return route.fulfill(error('not_found', 404));
    const member = group.members.find((item) => item.user_id === state.me?.id);

    if (path === '/groups/join') {
      if (body['token'] === 'old') return route.fulfill(error('invite_expired', 410));
      if (state.me && !member) {
        group.members.push({
          user_id: state.me.id,
          display_name: state.me.display_name,
          role: 'member',
          rsvp: null,
        });
      }
      return route.fulfill({ json: group });
    }
    if (path === '/groups/g1' && method === 'GET') {
      return member ? route.fulfill({ json: group }) : route.fulfill(error('not_a_member', 403));
    }
    if (path === '/groups/g1/invites') {
      return route.fulfill({
        status: 201,
        json: {
          invite_url: 'http://localhost:3000/groups/join?token=abc',
          expires_at: '2026-10-17T05:00:00Z',
        },
      });
    }
    if (path === '/groups/g1/rsvp' && member) {
      member.rsvp = String(body['status']);
      return route.fulfill({ json: {} });
    }
    if (path === '/groups/g1/checkpoints') {
      const rows = body['checkpoints'] as Array<{ name: string; lon: number; lat: number }>;
      group.checkpoints = rows.map((row, order) => ({ id: `c${order + 1}`, order, ...row }));
      return route.fulfill({ json: {} });
    }
    if (path === '/groups/g1/roll-calls') {
      group.roll_calls.push({ id: `r${group.roll_calls.length + 1}`, ...body });
      return route.fulfill({ status: 201, json: {} });
    }
    return route.fulfill(error('not_found', 404));
  });
  return state;
}

test('organizatorul creează tura, invită; un membru se alătură și răspunde', async ({ page }) => {
  const state = await mockApi(page);

  await page.goto('/groups/new');
  await expect(page.getByText('Montaro nu urmărește membrii grupului.').first()).toBeVisible();
  await page.getByLabel('Numele turei').fill('Tura de toamnă');
  await page.getByLabel('Data și ora plecării').fill('2026-10-10T08:00');
  await page.getByLabel('Traseu (opțional)').fill('Omu');
  await page.getByRole('button', { name: 'Caută traseul' }).click();
  await page.getByRole('button', { name: /Bușteni – Omu/ }).click();
  await page.getByLabel('Longitudine').fill('25.45');
  await page.getByLabel('Latitudine').fill('45.4');
  await page.getByLabel('Denumirea punctului de întâlnire').fill('Parcarea Gării');
  await page.getByRole('button', { name: 'Creează tura' }).click();

  await expect(page.getByRole('heading', { name: 'Tura de toamnă', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/groups\/g1$/);
  await expect(page.getByText('Parcarea Gării (45.40000, 25.45000)')).toBeVisible();

  await page.getByRole('button', { name: 'Copiază invitația' }).click();
  await expect(page.getByLabel('Linkul invitației')).toHaveValue(
    'http://localhost:3000/groups/join?token=abc',
  );

  // The invited person signs in and joins with an explicit action.
  state.me = MIHAI;
  await page.goto('/groups/join?token=abc');
  await page.getByRole('button', { name: 'Alătură-te turei' }).click();
  await expect(page).toHaveURL(/\/groups\/g1$/);
  await expect(page.getByTestId('member-u2')).toContainText('Fără răspuns');
  await expect(page.getByTestId('member-u1')).toContainText('Ana');

  await page.getByRole('button', { name: 'Vin', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Vin', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByTestId('member-u2')).toContainText('Vine');

  // A member has none of the organizer's tools.
  await expect(page.getByRole('heading', { name: 'Editează punctele de control' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copiază invitația' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Șterge tura' })).toHaveCount(0);
});

test('organizatorul editează punctele de control și face un apel', async ({ page }) => {
  const state = await mockApi(page);
  state.group = {
    id: 'g1',
    name: 'Tura de toamnă',
    start_at: '2026-10-10T05:00:00Z',
    meeting_point: null,
    notes: '',
    plan: null,
    trail: null,
    members: [
      { user_id: 'u1', display_name: 'Ana', role: 'organizer', rsvp: 'going' },
      { user_id: 'u2', display_name: 'Mihai', role: 'member', rsvp: 'maybe' },
    ],
    checkpoints: [],
    roll_calls: [],
  };
  await page.goto('/groups/g1');

  await page.getByRole('button', { name: 'Adaugă punct de control' }).click();
  await page.getByLabel('Numele punctului 1').fill('Cabana');
  await page.getByLabel('Longitudine, punctul 1').fill('25.46');
  await page.getByLabel('Latitudine, punctul 1').fill('45.42');
  await page.getByRole('button', { name: 'Salvează punctele' }).click();
  await expect(page.getByText('Punctele de control au fost salvate.')).toBeVisible();

  await page.getByLabel('Punctul de control', { exact: true }).selectOption({ label: 'Cabana' });
  await page.getByRole('group', { name: 'Ana' }).getByLabel('Prezent', { exact: true }).check();
  await page.getByRole('group', { name: 'Mihai' }).getByLabel('Absent', { exact: true }).check();
  await page.getByRole('button', { name: 'Salvează apelul' }).click();
  await expect(page.getByText('Prezenți: Ana')).toBeVisible();
  await expect(page.getByText('Absenți: Mihai')).toBeVisible();
});

test('invitația expirată afișează mesajul', async ({ page }) => {
  const state = await mockApi(page);
  state.me = MIHAI;
  state.group = {
    id: 'g1',
    name: 'Tura',
    start_at: '2026-10-10T05:00:00Z',
    meeting_point: null,
    notes: '',
    plan: null,
    trail: null,
    members: [{ user_id: 'u1', display_name: 'Ana', role: 'organizer', rsvp: 'going' }],
    checkpoints: [],
    roll_calls: [],
  };
  await page.goto('/groups/join?token=old');
  await page.getByRole('button', { name: 'Alătură-te turei' }).click();
  await expect(page.getByText('Invitația a expirat. Cere organizatorului una nouă.')).toBeVisible();
});

test('un vizitator neautentificat ajunge la autentificare', async ({ page }) => {
  const state = await mockApi(page);
  state.me = null;
  await page.goto('/groups/join?token=abc');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('aceleași texte în engleză', async ({ page }) => {
  await mockApi(page);
  await page.goto('/en/groups/new');
  await expect(page.getByText('Montaro does not track group members.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create the tour' })).toBeVisible();
});

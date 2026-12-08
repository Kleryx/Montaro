import { expect, type Page, test } from '@playwright/test';

const unauthorized = {
  status: 401,
  json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
};

interface StoredPlan {
  id: string;
  name: string;
  description: string | null;
  profile: string;
  waypoints: Array<{ lon: number; lat: number }>;
  geometry: unknown;
  visibility: 'private' | 'link';
}

const STATS = {
  length_m: 4200,
  ascent_m: 310,
  descent_m: 20,
  duration_s: null,
  min_ele_m: null,
  max_ele_m: null,
};

function present(plan: StoredPlan) {
  return {
    ...plan,
    stats: STATS,
    share_url: plan.visibility === 'link' ? `http://localhost:3000/plan?plan=${plan.id}` : null,
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-08T10:00:00Z',
  };
}

/** Simulated API: routing, and the plans of a signed-in user (`signedIn: false` answers `401`). */
async function mockApi(page: Page, options: { signedIn: boolean }) {
  const plans = new Map<string, StoredPlan>();
  let counter = 0;
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/routing/route') {
      const body = request.postDataJSON() as { waypoints: Array<{ lon: number; lat: number }> };
      return route.fulfill({
        json: {
          geometry: {
            type: 'LineString',
            coordinates: body.waypoints.map(({ lon, lat }) => [lon, lat, 1200]),
          },
          waypoints_snapped: body.waypoints.map(({ lon, lat }) => ({
            lon,
            lat,
            snap_distance_m: 2,
          })),
          stats: STATS,
          legs: [],
          surfaces: [],
          sac_scale: [],
          trails_used: [],
          attribution: ['© OpenStreetMap contributors'],
        },
      });
    }
    if (path === '/me/saved-trails/ids') {
      return options.signedIn ? route.fulfill({ json: { ids: [] } }) : route.fulfill(unauthorized);
    }
    if (path.startsWith('/plans')) {
      if (!options.signedIn) return route.fulfill(unauthorized);
      const id = path.split('/')[2];
      if (request.method() === 'POST') {
        counter += 1;
        const body = request.postDataJSON() as Omit<StoredPlan, 'id'>;
        const plan = { ...body, id: `plan-${counter}` };
        plans.set(plan.id, plan);
        return route.fulfill({ status: 201, json: present(plan) });
      }
      if (id === undefined) {
        const items = [...plans.values()].map((plan) => {
          const summary: Record<string, unknown> = { ...present(plan) };
          delete summary.waypoints;
          delete summary.geometry;
          return summary;
        });
        return route.fulfill({ json: { items, next_cursor: null } });
      }
      const plan = plans.get(id);
      if (!plan) {
        return route.fulfill({
          status: 404,
          json: { error: { code: 'not_found', message: 'Not found.', details: {} } },
        });
      }
      if (request.method() === 'DELETE') {
        plans.delete(id);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: present(plan) });
    }
    return route.fulfill(unauthorized);
  });
  return plans;
}

async function addPoint(page: Page, text: string) {
  const field = page.getByLabel('Adaugă punct după coordonate');
  await field.fill(text);
  await field.press('Enter');
}

test('salvează un plan, îl vezi în Salvate, îl copiezi ca link și îl ștergi', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const plans = await mockApi(page, { signedIn: true });
  await page.goto('/plan');
  await addPoint(page, '45.4012, 25.4563');
  await addPoint(page, '45.4412, 25.4863');
  await expect(page.getByText('Ruta a fost calculată pe poteci.')).toBeVisible();

  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Salvează planul' });
  await dialog.getByLabel('Nume').fill('Tura din Bucegi');
  await dialog.getByRole('radio', { name: 'Oricine are linkul' }).click();
  await expect(dialog.getByText('Oricine primește linkul poate vedea planul.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Salvează' }).click();
  await expect(page.getByText('Planul a fost salvat.')).toBeVisible();
  await expect(page).toHaveURL(/\?plan=plan-1/);
  expect(plans.get('plan-1')?.visibility).toBe('link');

  await page.goto('/saved');
  await page.getByRole('tab', { name: 'Planuri' }).click();
  const card = page.getByRole('article', { name: 'Tura din Bucegi' });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Copiază linkul planului: Tura din Bucegi' }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('http://localhost:3000/plan?plan=plan-1');

  await card.getByRole('link', { name: 'Deschide planul: Tura din Bucegi' }).click();
  await expect(page.getByTestId('waypoint-2')).toContainText('45.44120, 25.48630');

  await page.goto('/saved');
  await page.getByRole('tab', { name: 'Planuri' }).click();
  await page.getByRole('button', { name: 'Șterge planul: Tura din Bucegi' }).click();
  await page
    .getByRole('dialog', { name: 'Ștergi planul?' })
    .getByRole('button', { name: 'Șterge' })
    .click();
  await expect(page.getByText('Nu ai salvat încă niciun plan.')).toBeVisible();
});

test('planul altcuiva sau inexistent arată mesajul de acces', async ({ page }) => {
  await mockApi(page, { signedIn: true });
  await page.goto('/plan?plan=nu-exista');
  await expect(page.getByText('Planul nu există sau nu ai acces la el')).toBeVisible();
});

test('anonimul e trimis la autentificare și ruta rămâne după întoarcere', async ({ page }) => {
  await mockApi(page, { signedIn: false });
  await page.goto('/plan');
  await addPoint(page, '45.4012, 25.4563');
  await addPoint(page, '45.4412, 25.4863');
  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  await page.getByRole('dialog', { name: 'Salvează planul' }).getByLabel('Nume').fill('Tura mea');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvează' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fplan/);

  await page.goto('/plan');
  await expect(page.getByTestId('waypoint-2')).toContainText('45.44120, 25.48630');
});

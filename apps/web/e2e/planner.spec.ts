import { expect, type Page, test } from '@playwright/test';

interface RouteBody {
  waypoints: Array<{ lon: number; lat: number }>;
  profile: string;
}

/** Simulated API: routing answers with a line through the points; everything else is unauthorized. */
async function mockApi(
  page: Page,
  options: { routeError?: { status: number; code: string } } = {},
) {
  const requests: RouteBody[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/routing/route') {
      const body = request.postDataJSON() as RouteBody;
      requests.push(body);
      if (options.routeError) {
        const { status, code } = options.routeError;
        return route.fulfill({ status, json: { error: { code, message: code, details: {} } } });
      }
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
          stats: {
            length_m: 4200,
            ascent_m: null,
            descent_m: null,
            duration_s: null,
            min_ele_m: null,
            max_ele_m: null,
          },
          legs: [],
          surfaces: [],
          sac_scale: [],
          trails_used: [],
          attribution: ['© OpenStreetMap contributors'],
        },
      });
    }
    if (path === '/trails/busteni-omu') {
      return route.fulfill({
        json: {
          slug: 'busteni-omu',
          name: 'Bușteni – Vârful Omu',
          activity: 'hiking',
          geometry: {
            type: 'LineString',
            coordinates: [
              [25.45, 45.4],
              [25.46, 45.42],
              [25.456, 45.445],
            ],
          },
        },
      });
    }
    return route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    });
  });
  return requests;
}

async function addPoint(page: Page, text: string) {
  const field = page.getByLabel('Adaugă punct după coordonate');
  await field.fill(text);
  await field.press('Enter');
}

test('planificare doar cu tastatura: coordonate și listă produc o rută', async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto('/plan');

  await addPoint(page, '45.4012, 25.4563');
  await addPoint(page, '45.4412, 25.4863');
  await addPoint(page, '45.4612, 25.4963');

  const list = page.getByRole('list', { name: 'Punctele rutei' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('Ruta a fost calculată pe poteci.')).toBeVisible();

  // Reorder with the keyboard: the route is asked for again with the points in the new order.
  await page.getByRole('button', { name: 'Jos, punctul 1' }).press('Enter');
  await expect(page.getByTestId('waypoint-1')).toContainText('45.44120, 25.48630');
  await expect(page.getByText('Ruta a fost calculată pe poteci.')).toBeVisible();
  await expect.poll(() => requests.at(-1)?.waypoints[0]?.lat).toBe(45.4412);

  await page.getByRole('button', { name: 'Anulează' }).press('Enter');
  await expect(page.getByTestId('waypoint-1')).toContainText('45.40120, 25.45630');
});

test('Ctrl+Z anulează și Ctrl+Shift+Z reface', async ({ page }) => {
  await mockApi(page);
  await page.goto('/plan');
  await addPoint(page, '45.4012, 25.4563');
  await expect(
    page.getByRole('list', { name: 'Punctele rutei' }).getByRole('listitem'),
  ).toHaveCount(1);
  await page.locator('h1').click();
  await page.keyboard.press('Control+z');
  await expect(page.getByText('Atinge harta sau adaugă coordonate ca să începi.')).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  await expect(
    page.getByRole('list', { name: 'Punctele rutei' }).getByRole('listitem'),
  ).toHaveCount(1);
});

test('o eroare de rutare se afișează, fără linie între puncte', async ({ page }) => {
  await mockApi(page, { routeError: { status: 422, code: 'no_route' } });
  await page.goto('/plan');
  await addPoint(page, '45.4012, 25.4563');
  await addPoint(page, '45.4412, 25.4863');
  await expect(
    page.getByRole('region', { name: 'Planificatorul de trasee' }).getByRole('alert'),
  ).toContainText('Nu există o legătură pe poteci între aceste puncte');
});

test('?from_trail= precompletează punctele', async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto('/plan?from_trail=busteni-omu');
  const list = page.getByRole('list', { name: 'Punctele rutei' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByTestId('waypoint-1')).toContainText('45.40000, 25.45000');
  await expect(page.getByTestId('waypoint-2')).toContainText('45.44500, 25.45600');
  await expect.poll(() => requests.length).toBeGreaterThan(0);
});

test('aceleași texte în engleză', async ({ page }) => {
  await mockApi(page);
  await page.goto('/en/plan');
  await expect(page.getByRole('heading', { name: 'Planner' })).toBeVisible();
  await expect(page.getByLabel('Add a point by coordinates')).toBeVisible();
});

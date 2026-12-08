import { expect, type Page, test } from '@playwright/test';

interface StoredAlert {
  id: string;
  title: { ro: string; en: string | null };
  expired: boolean;
  [key: string]: unknown;
}

async function signInAs(page: Page, roles: string[]) {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        id: 'u1',
        email: 'a@exemplu.ro',
        email_verified: true,
        display_name: 'A',
        locale: 'ro',
        roles: roles.map((role) => ({ role, scope: null })),
      },
    }),
  );
  // The map is not needed here: the drawing also takes coordinates from the keyboard.
  await page.route('**/api/v1/map/config', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: 'provider_not_configured', message: 'No map.', details: {} } },
    }),
  );
}

/** An in-memory alerts API: create, list (active and with expired) and expire. */
async function mockAlertsApi(page: Page) {
  const store: StoredAlert[] = [];
  const publicShape = (alert: StoredAlert) =>
    Object.fromEntries(Object.entries(alert).filter(([key]) => key !== 'expired'));

  await page.route('**/api/v1/alerts?**', (route) => {
    const includeExpired = new URL(route.request().url()).searchParams.get('include_expired');
    const items = store
      .filter((alert) => includeExpired === 'true' || !alert.expired)
      .map(publicShape);
    return route.fulfill({ json: { items } });
  });
  await page.route('**/api/v1/admin/alerts', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const alert: StoredAlert = {
      ...(body as object),
      id: `alert-${store.length + 1}`,
      title: body.title as StoredAlert['title'],
      recurrence: null,
      updated_at: new Date().toISOString(),
      expired: false,
    };
    store.push(alert);
    await route.fulfill({ status: 201, json: publicShape(alert) });
  });
  await page.route('**/api/v1/admin/alerts/*/expire', async (route) => {
    const id = route.request().url().split('/').slice(-2, -1)[0];
    const alert = store.find((item) => item.id === id);
    if (alert) alert.expired = true;
    await route.fulfill({ json: alert ? publicShape(alert) : {} });
  });
  return store;
}

test('editorul creează o alertă cu sursă și o expiră', async ({ page }) => {
  await signInAs(page, ['editor']);
  const store = await mockAlertsApi(page);
  await page.goto('/admin/alerts');

  await expect(page.getByRole('heading', { level: 1, name: 'Alerte oficiale' })).toBeVisible();
  await page.getByRole('button', { name: 'Alertă nouă' }).click();

  const form = page.getByRole('form', { name: 'Alertă nouă' });
  await form.getByLabel('Titlu (română)').fill('Drum închis la Babele');
  await form.getByLabel('Text (română)').fill('Drumul spre Babele este închis pentru lucrări.');

  // No source: the form refuses to save and nothing is sent.
  await form.getByRole('button', { name: 'Salvează alerta' }).click();
  await expect(form.getByText('Numele sursei este obligatoriu.')).toBeVisible();
  expect(store).toHaveLength(0);

  await form.getByLabel('Numele sursei').fill('Parcul Natural Bucegi');
  await form.getByLabel('Adresa sursei (https://…)').fill('https://parc.exemplu.ro/alerta');

  // The preview is the trail-page banner.
  const preview = page.getByRole('region', { name: /Previzualizare/ });
  await expect(preview.getByText('Drumul spre Babele este închis pentru lucrări.')).toBeVisible();
  await expect(preview.getByRole('link', { name: 'Parcul Natural Bucegi' })).toBeVisible();

  await form.getByRole('radio', { name: 'Punct' }).click();
  await form.getByLabel('Longitudine').fill('25.45');
  await form.getByLabel('Latitudine').fill('45.4');
  await form.getByRole('button', { name: 'Adaugă punct' }).click();

  await form.getByRole('button', { name: 'Salvează alerta' }).click();

  await expect(page.getByText('Alerta a fost salvată.')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Drum închis la Babele' }),
  ).toBeVisible();
  expect(store).toHaveLength(1);
  expect(store[0]?.geometry).toEqual({ type: 'Point', coordinates: [25.45, 45.4] });
  expect(store[0]?.source).toEqual({
    name: 'Parcul Natural Bucegi',
    url: 'https://parc.exemplu.ro/alerta',
  });

  // Expire it, with a confirmation.
  await page.getByRole('button', { name: /Expiră acum alerta „Drum închis la Babele”/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Expiră alerta acum?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Expiră acum' }).click();

  await expect(page.getByText('Alerta a expirat.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Drum închis la Babele' })).toHaveCount(
    0,
  );
  await page.getByRole('radio', { name: 'Expirate' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Drum închis la Babele' }),
  ).toBeVisible();
});

test('API-ul refuză o alertă și eroarea apare lângă câmp', async ({ page }) => {
  await signInAs(page, ['admin']);
  await page.route('**/api/v1/alerts?**', (route) => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/v1/admin/alerts', (route) =>
    route.fulfill({
      status: 422,
      json: { error: { code: 'outside_coverage', message: 'Outside.', details: {} } },
    }),
  );
  await page.goto('/admin/alerts');
  await page.getByRole('button', { name: 'Alertă nouă' }).click();
  const form = page.getByRole('form', { name: 'Alertă nouă' });
  await form.getByLabel('Titlu (română)').fill('Alertă');
  await form.getByLabel('Text (română)').fill('Text.');
  await form.getByLabel('Numele sursei').fill('Sursa');
  await form.getByLabel('Adresa sursei (https://…)').fill('https://sursa.ro/a');
  await form.getByRole('radio', { name: 'Punct' }).click();
  await form.getByLabel('Longitudine').fill('25');
  await form.getByLabel('Latitudine').fill('46');
  await form.getByRole('button', { name: 'Adaugă punct' }).click();
  await form.getByRole('button', { name: 'Salvează alerta' }).click();
  await expect(
    form.getByText('Zona desenată este în afara teritoriului acoperit de Montaro.'),
  ).toBeVisible();
  await expect(page.getByText('Alerta a fost salvată.')).toHaveCount(0);
});

test('rolul fără acces nu deschide secțiunea', async ({ page }) => {
  await signInAs(page, ['moderator']);
  await page.goto('/admin/alerts');
  await expect(page.getByText('Rolul tău nu are acces la această secțiune.')).toBeVisible();
});

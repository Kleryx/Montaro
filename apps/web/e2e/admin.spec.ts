import { expect, type Page, test } from '@playwright/test';

const PLACEHOLDERS = [
  'moderation',
  'trails',
  'trails/verification',
  'trails/overrides',
  'alerts',
  'avalanche',
  'marking-reports',
  'imports',
  'audit',
  'organizations',
  'areas',
  'areas/rules',
  'insights',
];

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
}

test('meniul diferă după rol', async ({ page }) => {
  await signInAs(page, ['moderator']);
  await page.goto('/admin');
  const nav = page.getByRole('navigation', { name: 'Navigare administrare' });
  await expect(nav.getByRole('link', { name: 'Moderare' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Utilizatori' })).toHaveCount(0);
});

test('adminul deschide fiecare secțiune', async ({ page }) => {
  await signInAs(page, ['admin']);
  for (const path of PLACEHOLDERS) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Acces interzis')).toHaveCount(0);
  }
});

test('rolul greșit primește refuz pe secțiune', async ({ page }) => {
  await signInAs(page, ['moderator']);
  await page.goto('/admin/users');
  await expect(page.getByText('Rolul tău nu are acces la această secțiune.')).toBeVisible();
});

test('anonimul ajunge la autentificare', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    }),
  );
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('adminul caută un utilizator și îi schimbă rolurile', async ({ page }) => {
  await signInAs(page, ['admin']);
  const bob = {
    id: 'u-bob',
    email: 'bob@exemplu.ro',
    display_name: 'Bob',
    created_at: '2026-01-01T00:00:00Z',
    roles: [],
    banned_until: null,
  };
  await page.route('**/api/v1/admin/users?**', (route) =>
    route.fulfill({ json: { items: [bob], next_cursor: null } }),
  );
  await page.route('**/api/v1/admin/users', (route) =>
    route.fulfill({ json: { items: [bob], next_cursor: null } }),
  );
  let body: unknown;
  await page.route('**/api/v1/admin/users/u-bob/roles', async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ json: { ...bob, roles: [{ role: 'editor', scope: null }] } });
  });
  await page.goto('/admin/users');
  const searched = page.waitForRequest((request) => request.url().includes('q=bob'));
  await page.getByLabel('Caută utilizator').fill('bob');
  await searched;
  await page.getByRole('button', { name: 'Editează rolurile lui Bob' }).click();
  await page.getByRole('checkbox', { name: 'Editor' }).check();
  await page.getByRole('button', { name: 'Salvează' }).click();
  await expect.poll(() => body).toEqual({ roles: [{ role: 'editor', scope: null }] });
});

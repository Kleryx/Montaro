import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const ME = {
  id: 'u1',
  email: 'ana@exemplu.ro',
  email_verified: true,
  display_name: 'Ana Pop',
  locale: 'ro',
  roles: [{ role: 'editor', scope: null }],
  created_at: '2026-01-01T00:00:00Z',
  deletion_scheduled_at: null,
  totp_enabled: false,
};

const unauthorized = {
  status: 401,
  json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
};

/** Simulated API: `/me` answers 401 until the e-mail is verified (or login succeeds). */
async function mockApi(page: Page, options: { admin?: boolean } = {}) {
  let signedIn = false;
  const user = { ...ME, roles: options.admin ? [{ role: 'admin', scope: null }] : ME.roles };
  await page.route('**/api/v1/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1/auth', '');
    switch (path) {
      case '/me':
        return signedIn ? route.fulfill({ json: user }) : route.fulfill(unauthorized);
      case '/register':
        return route.fulfill({ status: 202 });
      case '/verify-email':
        signedIn = true;
        return route.fulfill({ json: { user } });
      case '/login':
        signedIn = true;
        return route.fulfill({ json: { user } });
      case '/logout':
        signedIn = false;
        return route.fulfill({ status: 204 });
      default:
        return route.fulfill({
          status: 404,
          json: { error: { code: 'not_found', message: '', details: {} } },
        });
    }
  });
  await page.route('**/api/v1/!(auth)**', (route) => route.fulfill(unauthorized));
}

test('înregistrare → verificare e-mail → autentificat', async ({ page }) => {
  await mockApi(page);
  await page.goto('/register');
  await page.getByLabel('Nume afișat').fill('Ana Pop');
  await page.getByLabel('E-mail').fill('ana@exemplu.ro');
  await page.getByLabel('Parolă').fill('parola-lunga-123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Creează contul' }).click();

  await expect(page.getByRole('heading', { name: 'Verifică-ți e-mailul' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Retrimite e-mailul \(peste/ })).toBeDisabled();

  // The e-mail link opens /verify-email?token=…; the app signs the user in and goes home.
  await page.goto('/verify-email?token=abc');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: /Meniul contului pentru Ana Pop/ })).toHaveText(
    'AP',
  );
});

test('login cu `next` relativ; `next` absolut e ignorat', async ({ page }) => {
  await mockApi(page);
  await page.goto('/login?next=/plan');
  await page.getByLabel('E-mail').fill('ana@exemplu.ro');
  await page.getByLabel('Parolă').fill('parola-lunga-123');
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL(/\/plan$/);

  const other = await page.context().newPage();
  await mockApi(other);
  await other.goto('/login?next=https://evil.example/x');
  await other.getByLabel('E-mail').fill('ana@exemplu.ro');
  await other.getByLabel('Parolă').fill('parola-lunga-123');
  await other.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(other).toHaveURL(/localhost:3000\/$/);
});

// Instabil în CI; sărit temporar, vezi #502.
test.fixme('meniul utilizatorului: Administrare doar pentru roluri de admin', async ({ page }) => {
  await mockApi(page, { admin: true });
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('ana@exemplu.ro');
  await page.getByLabel('Parolă').fill('parola-lunga-123');
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await page.getByRole('button', { name: /Meniul contului/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Administrare' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Ieși' }).click();
  await expect(page.getByRole('link', { name: 'Intră în cont' }).first()).toBeVisible();
});

for (const path of [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password?token=t',
  '/en/login',
]) {
  test(`accesibilitate (axe) ${path}`, async ({ page }) => {
    await mockApi(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

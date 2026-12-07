import { expect, type Page, test } from '@playwright/test';

const PAGES = [
  'security',
  'privacy',
  'data',
  'connections',
  'notifications',
  'billing',
  'organization',
  'security/2fa',
];

async function anonymous(page: Page) {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    }),
  );
}

async function signedIn(page: Page) {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: {
        id: 'u1',
        email: 'a@exemplu.ro',
        email_verified: true,
        display_name: 'Ana',
        locale: 'ro',
        roles: [],
        created_at: '2026-01-01T00:00:00Z',
        deletion_scheduled_at: null,
        totp_enabled: false,
      },
    }),
  );
  await page.route('**/api/v1/me/sessions', (route) => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/v1/me/notification-preferences', (route) =>
    route.fulfill({
      json: {
        alerts_saved_trails: true,
        trip_plan: true,
        community_replies: true,
        product_news: false,
        channels: { push: true, email: true },
      },
    }),
  );
}

test('anonimul ajunge la autentificare cu next=/account', async ({ page }) => {
  await anonymous(page);
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/account');
});

test('anonimul de pe o subpagină se întoarce tot acolo', async ({ page }) => {
  await anonymous(page);
  await page.goto('/account/security');
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/account/security');
});

test('meniul are 8 intrări și fiecare pagină se încarcă', async ({ page }) => {
  await signedIn(page);
  await page.goto('/account');
  const nav = page.getByRole('navigation', { name: 'Setările contului' });
  await expect(nav.getByRole('link')).toHaveCount(8);
  await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible();
  for (const path of PAGES) {
    await page.goto(`/account/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

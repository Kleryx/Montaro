import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: '', details: {} } },
    }),
  );
});

test('butoanele de apel sunt mari, au tel: și trec axe', async ({ page }) => {
  await page.goto('/safety');
  for (const [name, href] of [
    [/Sună la 112/, 'tel:112'],
    [/Sună la Salvamont/, 'tel:+40725826668'],
  ] as const) {
    const link = page.getByRole('link', { name });
    await expect(link).toHaveAttribute('href', href);
    const box = await link.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(64);
  }
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('poziția se arată în trei formate și textul de trimis o conține', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation', 'clipboard-read', 'clipboard-write']);
  await context.setGeolocation({ latitude: 45.4458, longitude: 25.4567, accuracy: 12 });
  await page.goto('/safety');
  await page.getByRole('button', { name: 'Arată poziția mea' }).click();
  await expect(page.getByText('45.445800, 25.456700')).toBeVisible();
  await expect(page.getByText('35 N 379311 E 5033633 N')).toBeVisible();
  await page.getByRole('button', { name: 'Copiază' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(
    /^Sunt la 45\.445800, 25\.456700 \(±\d+ m\), ora \d{2}:\d{2}\. https:\/\/www\.openstreetmap\.org\//,
  );
});

test('fără permisiune apare mesajul, iar apelul rămâne posibil', async ({ page, context }) => {
  await context.clearPermissions();
  await page.goto('/safety');
  await page.getByRole('button', { name: 'Arată poziția mea' }).click();
  await expect(page.getByText(/Nu avem acces la locație|Nu am putut afla poziția/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Sună la 112/ })).toBeVisible();
});

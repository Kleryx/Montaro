import { expect, type Page, test } from '@playwright/test';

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

const ITEM = {
  id: 'q1',
  target: { type: 'review', id: 't1' },
  flags_count: 3,
  reasons: ['spam', 'offensive'],
  preview: {
    text: 'Recenzie suspectă cu un link.',
    image_url: null,
    author: { id: 'u9', display_name: 'Vlad' },
  },
  auto_hidden: true,
  created_at: '2026-06-01T12:00:00Z',
  status: 'open',
};

/** An in-memory queue: a decision resolves the item, so it leaves the "open" list. */
async function mockQueue(page: Page) {
  const decisions: unknown[] = [];
  let resolved = false;
  await page.route('**/api/v1/admin/moderation/queue?**', (route) => {
    const status = new URL(route.request().url()).searchParams.get('status');
    const items = status === 'open' && !resolved ? [ITEM] : [];
    return route.fulfill({ json: { items, next_cursor: null } });
  });
  await page.route('**/api/v1/admin/moderation/items/q1/decision', async (route) => {
    decisions.push(route.request().postDataJSON());
    resolved = true;
    await route.fulfill({ json: { id: 'q1', status: 'resolved' } });
  });
  return decisions;
}

test('moderatorul șterge un element semnalat după confirmare', async ({ page }) => {
  await signInAs(page, ['moderator']);
  const decisions = await mockQueue(page);
  await page.goto('/admin/moderation');

  await expect(page.getByRole('heading', { level: 1, name: 'Coada de moderare' })).toBeVisible();
  await expect(page.getByText('Recenzie suspectă cu un link.')).toBeVisible();
  await expect(page.getByText('3 semnalări')).toBeVisible();
  await expect(page.getByText('Ascuns automat')).toBeVisible();

  await page.getByLabel('Notă (opțional)').fill('Link comercial.');
  await page.getByRole('button', { name: /Șterge/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirmă decizia' });
  await expect(dialog.getByText('Elementul va fi șters definitiv.')).toBeVisible();
  expect(decisions).toHaveLength(0);

  await dialog.getByRole('button', { name: 'Confirmă' }).click();
  await expect(page.getByText('Decizia a fost salvată.')).toBeVisible();
  await expect(page.getByText('Recenzie suspectă cu un link.')).toHaveCount(0);
  expect(decisions).toEqual([{ action: 'delete', note: 'Link comercial.', ban_user_days: 0 }]);
});

test('un editor nu are acces la coada de moderare', async ({ page }) => {
  await signInAs(page, ['editor']);
  await page.goto('/admin/moderation');
  await expect(page.getByText('Rolul tău nu are acces la această secțiune.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Coada de moderare' })).toHaveCount(0);
});

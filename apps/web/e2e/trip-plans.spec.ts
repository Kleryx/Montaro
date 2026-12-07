import { expect, type Page, test } from '@playwright/test';

const PLAN = {
  id: 'p1',
  status: 'pending_contact_confirmation',
  title: 'Bușteni – Omu',
  start_at: '2026-07-14T06:00:00Z',
  expected_return_at: '2026-07-14T16:00:00Z',
  contact: { name: 'Mara', email: 'mara@exemplu.ro' },
  notes: null,
};

/** Simulated API holding one plan whose status the test moves along. */
async function mockApi(page: Page) {
  const state = { plans: [] as (typeof PLAN)[], answers: [] as string[] };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === '/auth/me')
      return json({ error: { code: 'unauthorized', message: '', details: {} } }, 401);
    if (path === '/search') {
      return json({ items: [{ type: 'trail', id: 't1', name: 'Bușteni – Omu', subtitle: null }] });
    }
    if (path === '/trip-plans' && request.method() === 'GET') return json({ items: state.plans });
    if (path === '/trip-plans' && request.method() === 'POST') {
      state.plans = [{ ...PLAN }];
      return json({ id: 'p1', status: 'pending_contact_confirmation' }, 201);
    }
    if (path === '/public/trip-plans/confirm') {
      const { token } = request.postDataJSON() as { token: string };
      if (token === 'old') {
        return json({ error: { code: 'token_expired', message: '', details: {} } }, 410);
      }
      state.answers.push('confirm');
      state.plans = state.plans.map((plan) => ({ ...plan, status: 'active' }));
      return json({});
    }
    if (path === '/trip-plans/p1/check-in') {
      state.plans = state.plans.map((plan) => ({ ...plan, status: 'completed' }));
      return json({ status: 'completed' });
    }
    return json({}, 404);
  });
  return state;
}

test('plan nou → acceptul contactului → am ajuns cu bine', async ({ page }) => {
  await mockApi(page);
  await page.goto('/safety/trip-plans');
  await expect(page.getByText('Montaro nu anunță Salvamont sau 112.').first()).toBeVisible();

  await page.getByLabel('Traseu').fill('Omu');
  await page.getByRole('button', { name: 'Caută traseul' }).click();
  await page.getByRole('button', { name: /Bușteni – Omu/ }).click();
  await page.getByLabel('Data și ora plecării').fill('2026-07-14T06:00');
  await page.getByLabel('Ora estimată de întoarcere').fill('2026-07-14T16:00');
  await page.getByLabel('Numele persoanei de contact').fill('Mara');
  await page.getByLabel('E-mailul persoanei de contact').fill('mara@exemplu.ro');
  await page.getByRole('button', { name: 'Salvează planul' }).click();

  const card = page.getByRole('article', { name: 'Bușteni – Omu' });
  await expect(card.getByText('Stare: Așteaptă acceptul contactului')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Am ajuns cu bine' })).toHaveCount(0);

  // The contact opens the link from the e-mail and accepts.
  await page.goto('/trip-contact/confirm?token=abc');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/Ai acceptat să fii persoana de contact/i)).toBeVisible();

  await page.goto('/safety/trip-plans');
  const active = page.getByRole('article', { name: 'Bușteni – Omu' });
  await expect(active.getByText('Stare: Activ')).toBeVisible();
  await active.getByRole('button', { name: 'Am ajuns cu bine' }).click();
  await expect(active.getByText('Stare: Încheiat')).toBeVisible();
});

test('token expirat pe pagina contactului', async ({ page }) => {
  await mockApi(page);
  await page.goto('/trip-contact/confirm?token=old');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Linkul a expirat.' })).toBeVisible();
});

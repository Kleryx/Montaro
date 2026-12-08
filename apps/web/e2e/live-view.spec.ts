import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const NOW = new Date('2026-07-14T09:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

function share(ageMinutes: number, overrides: Record<string, unknown> = {}) {
  return {
    label: 'Tura la Omu',
    status: 'active',
    expires_at: '2026-07-14T12:00:00Z',
    last_position: {
      lon: 25.4567,
      lat: 45.4458,
      accuracy_m: 12.4,
      recorded_at: minutesAgo(ageMinutes),
      battery_pct: 78,
    },
    track: {
      type: 'LineString',
      coordinates: [
        [25.45, 45.44],
        [25.4567, 45.4458],
      ],
    },
    plan: null,
    ...overrides,
  };
}

/** Simulated API: `respond` decides the answer for the public share; every request is counted. */
async function mockApi(page: Page, respond: (call: number) => { status: number; body: unknown }) {
  const state = { calls: 0 };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path.startsWith('/public/live-shares/')) {
      state.calls += 1;
      const { status, body } = respond(state.calls);
      return route.fulfill({ status, json: body });
    }
    // Everything else (session, map configuration) is unavailable in these tests.
    return route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: '', details: {} } },
    });
  });
  return state;
}

const EMERGENCY =
  'Montaro nu anunță automat serviciile de urgență. Dacă ești îngrijorat, sună la 112.';

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
});

test('arată poziția, vârsta ei și bateria, nu e indexată și trece axe', async ({ page }) => {
  await mockApi(page, () => ({ status: 200, body: share(5) }));
  await page.goto('/live/tok123');

  await expect(page.getByRole('heading', { name: 'Tura la Omu' })).toBeVisible();
  await expect(page.getByTestId('last-position')).toContainText(/acum 5 min \(ora \d\d:\d\d\)/);
  await expect(page.getByText('78%')).toBeVisible();
  await expect(page.getByText(EMERGENCY)).toBeVisible();
  const call = page.getByRole('link', { name: 'Sună la 112' });
  await expect(call).toHaveAttribute('href', 'tel:112');
  expect((await call.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('după 15 minute fără poziții apare avertizarea', async ({ page }) => {
  await mockApi(page, () => ({ status: 200, body: share(20) }));
  await page.goto('/live/tok123');
  await expect(
    page.getByText(
      'Nu am primit poziții de 20 de minute. Telefonul poate fi fără semnal sau descărcat.',
    ),
  ).toBeVisible();
});

test('pagina se reîmprospătează la 30 de secunde', async ({ page }) => {
  const state = await mockApi(page, (call) => ({
    status: 200,
    body: call === 1 ? share(5) : share(1),
  }));
  await page.goto('/live/tok123');
  await expect(page.getByTestId('last-position')).toContainText('acum 5 min');
  await page.clock.fastForward(31_000);
  await expect(page.getByTestId('last-position')).toContainText('acum 1 min');
  expect(state.calls).toBeGreaterThanOrEqual(2);
});

test('partajarea încheiată, expirată și linkul invalid au mesajele lor', async ({ page }) => {
  await mockApi(page, () => ({ status: 200, body: share(5, { status: 'ended' }) }));
  await page.goto('/live/tok123');
  await expect(page.getByText('Partajarea s-a încheiat.')).toBeVisible();
  await expect(page.getByTestId('last-position')).toHaveCount(0);
  await expect(page.getByText(EMERGENCY)).toBeVisible();

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await mockApi(page, () => ({ status: 200, body: share(5, { status: 'expired' }) }));
  await page.goto('/live/tok123');
  await expect(page.getByText('Partajarea s-a încheiat.')).toBeVisible();

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await mockApi(page, () => ({
    status: 404,
    body: { error: { code: 'not_found', message: '', details: {} } },
  }));
  await page.goto('/live/nu-exista');
  await expect(page.getByText('Linkul nu e valid.')).toBeVisible();
  await expect(page.getByText(EMERGENCY)).toBeVisible();
});

test('în engleză, textele sunt traduse', async ({ page }) => {
  await mockApi(page, () => ({ status: 200, body: share(20) }));
  await page.goto('/en/live/tok123');
  await expect(page.getByText(/No positions received for 20 minutes/)).toBeVisible();
  await expect(
    page.getByText(
      'Montaro does not automatically alert the emergency services. If you are worried, call 112.',
    ),
  ).toBeVisible();
});

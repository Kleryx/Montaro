import { expect, test } from '@playwright/test';

const AREA_ID = '3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f';

const TRAIL = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'poiana-cabana-exemplu',
  name: 'Poiana Izvoarelor – Cabana Exemplu',
  from_name: null,
  to_name: null,
  ref: null,
  activity: 'hiking',
  marking: { shape: 'stripe', color: 'red', raw: null },
  length_m: 5200,
  ascent_m: 300,
  descent_m: 300,
  duration_s: 9000,
  effort: 1,
  sac_scale_max: 'T1',
  is_loop: false,
  start: { type: 'Point', coordinates: [25.45, 45.4] },
  bbox: [25.45, 45.4, 25.47, 45.42],
  areas: [{ id: AREA_ID, kind: 'massif', name: 'Munții Exemplu' }],
  status: 'active',
};

test('întrebările duc la trasee potrivite, iar răspunsurile persistă local', async ({ page }) => {
  const queries: string[] = [];
  await page.route('**/api/v1/trails?**', (route) => {
    queries.push(new URL(route.request().url()).search);
    return route.fulfill({
      json: { items: [TRAIL], next_cursor: null, total_estimate: 1 },
    });
  });

  await page.goto('/ro/start');
  await expect(page.getByRole('heading', { level: 1, name: 'Prima ta tură' })).toBeVisible();
  await expect(
    page.getByText('Nu garantează că un traseu e potrivit sau sigur pentru tine.'),
  ).toBeVisible();

  await page.getByRole('radio', { name: 'Prima tură' }).check();
  await page.getByRole('radio', { name: '2–3 ore' }).check();
  await expect(page.getByRole('link', { name: TRAIL.name })).toBeVisible();

  const last = new URLSearchParams(queries.at(-1));
  expect(last.getAll('effort')).toEqual(['1', '2']);
  expect(last.get('sac_max')).toBe('T2');
  expect(last.get('duration_max')).toBe('10800');
  await expect(page.getByRole('link', { name: 'Cum citești marcajele' })).toHaveAttribute(
    'href',
    '/learn/marcaje',
  );

  await page.reload();
  await expect(page.getByRole('radio', { name: 'Prima tură' })).toBeChecked();
  await expect(page.getByRole('link', { name: TRAIL.name })).toBeVisible();

  await page.getByRole('button', { name: 'Șterge răspunsurile' }).click();
  await expect(page.getByRole('radio', { name: 'Prima tură' })).not.toBeChecked();
  await expect(page.getByText('Alege experiența și durata ca să vezi sugestii.')).toBeVisible();
});

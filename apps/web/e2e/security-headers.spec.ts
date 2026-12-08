import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
    }),
  );
});

function directive(csp: string, name: string): string[] {
  const found = csp.split(';').find((part) => part.trim().startsWith(`${name} `));
  return found ? found.trim().split(/\s+/).slice(1) : [];
}

for (const path of ['/', '/en', '/login', '/nu-exista']) {
  test(`antetele de securitate pe ${path}`, async ({ page }) => {
    const response = await page.goto(path);
    const headers = response?.headers() ?? {};
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toBe('geolocation=(self), camera=(), microphone=()');

    const csp = headers['content-security-policy'] ?? '';
    expect(directive(csp, 'default-src')).toEqual(["'self'"]);
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(csp, 'worker-src')).toEqual(["'self'", 'blob:']);
    expect(directive(csp, 'style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directive(csp, 'img-src')).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:']));
    expect(directive(csp, 'connect-src')).toContain("'self'");
  });
}

test('harta se încarcă fără încălcări de CSP', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) violations.push(message.text());
  });
  page.on('pageerror', (error) => violations.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Navigare principală' }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  // Scripts, styles, API calls and map workers must all run under the policy.
  expect(violations.filter((text) => !text.includes('tiles.'))).toEqual([]);
});

test('security.txt e servit ca text simplu, cu expirare la un an', async ({ request }) => {
  const response = await request.get('/.well-known/security.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/plain');
  const lines = Object.fromEntries(
    (await response.text())
      .split('\n')
      .filter(Boolean)
      .map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]),
  );
  expect(lines['Contact']).toMatch(/^(mailto:|https:\/\/)/);
  expect(lines['Policy']).toMatch(/^https:\/\//);
  expect(lines['Canonical']).toMatch(/\/\.well-known\/security\.txt$/);
  const days = (new Date(lines['Expires'] ?? '').getTime() - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(360);
  expect(days).toBeLessThan(367);
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
});

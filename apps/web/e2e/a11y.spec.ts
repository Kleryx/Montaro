import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

import { handle } from '../../../tools/mock-api/handler.mjs';

// Accessibility audit (issue #187): axe on the main pages in the three themes. The API and the
// tiles are served by the simulated API of `tools/mock-api` (same fixtures as Lighthouse CI).
// Any violation of impact "serious" or "critical" fails the test; there are no exceptions.

const MOCK_ORIGIN = 'https://mock.montaro.test';
const SLUG = 'poiana-cabana-exemplu';

const THEMES = ['light', 'dark', 'sun'] as const;

const PAGES = [
  { name: 'explorare', path: '/', heading: null, signedIn: false },
  { name: 'pagina de traseu', path: `/trails/${SLUG}`, heading: 'h1', signedIn: false },
  { name: 'planificator', path: '/plan', heading: null, signedIn: false },
  { name: 'autentificare', path: '/login', heading: 'h1', signedIn: false },
  { name: 'siguranță', path: '/safety', heading: 'h1', signedIn: false },
  { name: 'cont', path: '/account', heading: 'h1', signedIn: true },
] as const;

async function mockApi(page: Page, signedIn: boolean) {
  const serve = (route: import('@playwright/test').Route) => {
    const url = new URL(route.request().url());
    const result = handle({
      method: route.request().method(),
      pathname: url.pathname,
      search: url.search,
      origin: MOCK_ORIGIN,
      signedIn,
    });
    return route.fulfill({
      status: result.status,
      ...(typeof result.body === 'string'
        ? { body: result.body, contentType: result.contentType ?? 'text/plain' }
        : { json: result.body }),
    });
  };
  await page.route('**/api/v1/**', serve);
  await page.route(`${MOCK_ORIGIN}/**`, serve);
}

for (const theme of THEMES) {
  test.describe(`tema ${theme}`, () => {
    for (const target of PAGES) {
      test(`${target.name}: fără încălcări serious sau critical`, async ({
        page,
        context,
        baseURL,
      }) => {
        await context.addCookies([
          { name: 'montaro_theme', value: theme, url: baseURL ?? 'http://localhost:3000' },
        ]);
        await mockApi(page, target.signedIn);
        await page.goto(target.path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page).toHaveURL(new RegExp(`${target.path === '/' ? '/$' : target.path}`));
        await expect(page.locator('main, [role="main"]').first()).toBeVisible();
        if (target.heading) await expect(page.locator(target.heading).first()).toBeVisible();

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const blocking = results.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(
          blocking.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.map((n) => n.target.join(' ')),
          })),
        ).toEqual([]);
      });
    }
  });
}

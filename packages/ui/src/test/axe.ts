import axe from 'axe-core';
import { expect } from 'vitest';

/** No axe violations. Colour contrast is checked by the tokens contrast test (jsdom has no layout). */
export async function expectNoAxeViolations(root: Element = document.body): Promise<void> {
  const results = await axe.run(root, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

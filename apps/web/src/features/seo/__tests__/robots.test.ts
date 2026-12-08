import { describe, expect, it } from 'vitest';

import { buildRobots } from '../robots';

describe('robots', () => {
  it('allows everything except account, admin and api, and points to the sitemap', () => {
    const robots = buildRobots();
    const rules = Array.isArray(robots.rules) ? robots.rules[0] : robots.rules;
    expect(rules?.allow).toBe('/');
    expect(rules?.disallow).toEqual(
      expect.arrayContaining(['/account', '/admin', '/api', '/en/account', '/en/admin']),
    );
    expect(robots.sitemap).toBe('http://localhost:3000/sitemap.xml');
  });
});

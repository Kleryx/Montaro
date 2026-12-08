import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { buildSitemap, collectTrailSlugs, trailSitemap } from '../sitemap';

function summary(slug: string, status = 'active') {
  return {
    id: slug,
    slug,
    name: slug,
    activity: 'hiking',
    length_m: null,
    ascent_m: null,
    duration_s: null,
    effort: null,
    start: null,
    areas: [],
    status,
  };
}

function serve(pages: Record<string, { slugs: string[]; next: string | null }>) {
  const seen: string[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/trails`, ({ request }) => {
      const url = new URL(request.url);
      const cursor = url.searchParams.get('cursor') ?? '';
      seen.push(`${cursor}|${url.searchParams.get('limit')}`);
      const page = pages[cursor] ?? { slugs: [], next: null };
      return HttpResponse.json({
        items: page.slugs.map((slug) => summary(slug)),
        next_cursor: page.next,
        total_estimate: 5,
      });
    }),
  );
  return seen;
}

describe('trail sitemap', () => {
  it('walks all three cursor pages with limit=100', async () => {
    const seen = serve({
      '': { slugs: ['a', 'b'], next: 'c1' },
      c1: { slugs: ['c', 'd'], next: 'c2' },
      c2: { slugs: ['e'], next: null },
    });
    const entries = await trailSitemap();
    expect(seen).toEqual(['|100', 'c1|100', 'c2|100']);
    expect(entries).toHaveLength(10);
    expect(entries.map((entry) => entry.url)).toContain('http://localhost:3000/en/trails/e');
  });

  it('lists both languages with alternates', () => {
    const [ro, en] = buildSitemap(['a']) as [
      ReturnType<typeof buildSitemap>[number],
      ReturnType<typeof buildSitemap>[number],
    ];
    expect(ro.url).toBe('http://localhost:3000/trails/a');
    expect(en.url).toBe('http://localhost:3000/en/trails/a');
    expect(ro.alternates?.languages).toEqual({
      ro: 'http://localhost:3000/trails/a',
      en: 'http://localhost:3000/en/trails/a',
    });
  });

  it('skips retired trails and stops at the limit', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails`, () =>
        HttpResponse.json({
          items: [summary('a'), summary('gone', 'retired'), summary('b'), summary('c')],
          next_cursor: 'more',
          total_estimate: 4,
        }),
      ),
    );
    expect(await collectTrailSlugs(2)).toEqual(['a', 'b']);
  });

  it('fails instead of returning a partial sitemap when the API fails', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails`, () =>
        HttpResponse.json({ error: { code: 'x', message: 'x' } }, { status: 500 }),
      ),
    );
    await expect(trailSitemap()).rejects.toThrow();
  });
});

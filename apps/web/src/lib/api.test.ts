import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { server } from '../test/server';
import { API_URL, ApiError, apiFetch } from './api';

const trailSchema = z.object({ slug: z.string(), length_m: z.number() });

async function caught(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected an ApiError');
}

describe('apiFetch', () => {
  it('validează și întoarce răspunsul', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails/omu`, () =>
        HttpResponse.json({ slug: 'omu', length_m: 1200 }),
      ),
    );
    await expect(apiFetch('/api/v1/trails/omu', { schema: trailSchema })).resolves.toEqual({
      slug: 'omu',
      length_m: 1200,
    });
  });

  it('transformă eroarea API în ApiError', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails/x`, () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'Trail not found.', details: { slug: 'x' } } },
          { status: 404 },
        ),
      ),
    );
    const error = await caught(apiFetch('/api/v1/trails/x', { schema: trailSchema }));
    expect(error).toMatchObject({ code: 'not_found', status: 404, details: { slug: 'x' } });
    expect(error.message).toBe('Trail not found.');
  });

  it('raportează eroarea de rețea cu status 0', async () => {
    server.use(http.get(`${API_URL}/api/v1/trails/y`, () => HttpResponse.error()));
    const error = await caught(apiFetch('/api/v1/trails/y', { schema: trailSchema }));
    expect(error).toMatchObject({ code: 'network_error', status: 0 });
  });

  it('respinge un răspuns care nu respectă schema', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/trails/z`, () =>
        HttpResponse.json({ slug: 'z', length_m: '1 km' }),
      ),
    );
    const error = await caught(apiFetch('/api/v1/trails/z', { schema: trailSchema }));
    expect(error).toMatchObject({ code: 'invalid_response', status: 200 });
  });

  it('trimite tokenul CSRF și cookie-urile la metodele care modifică date', async () => {
    document.cookie = 'montaro_csrf=abc123';
    let seen: { csrf: string | null; body: unknown } = { csrf: null, body: null };
    server.use(
      http.post(`${API_URL}/api/v1/saved`, async ({ request }) => {
        seen = { csrf: request.headers.get('X-CSRF-Token'), body: await request.json() };
        return HttpResponse.json({ slug: 'omu', length_m: 1 });
      }),
    );
    await apiFetch('/api/v1/saved', { method: 'POST', body: { slug: 'omu' }, schema: trailSchema });
    expect(seen).toEqual({ csrf: 'abc123', body: { slug: 'omu' } });
  });
});

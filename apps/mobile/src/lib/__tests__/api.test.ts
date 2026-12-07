import { getResponse, http, HttpResponse, type RequestHandler } from 'msw';
import { z } from 'zod';

import { API_URL, ApiError, apiFetch, clearToken, setToken } from '../api';

/**
 * MSW handlers answer `fetch` without patching Node's HTTP stack (the Node interceptor
 * loads a WASM file through `import.meta`, which Jest's CommonJS runtime cannot do).
 */
function createServer() {
  let handlers: RequestHandler[] = [];
  const realFetch = globalThis.fetch;
  return {
    use(...next: RequestHandler[]) {
      handlers = [...next, ...handlers];
    },
    resetHandlers() {
      handlers = [];
    },
    listen() {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await getResponse(handlers, new Request(input, init));
        if (!response) throw new Error(`Unhandled request: ${String(input)}`);
        if (response.type === 'error') throw new TypeError('Network request failed');
        return response;
      }) as typeof fetch;
    },
    close() {
      globalThis.fetch = realFetch;
    },
  };
}

const server = createServer();
beforeAll(() => server.listen());
afterEach(async () => {
  server.resetHandlers();
  await clearToken();
});
afterAll(() => server.close());

const schema = z.object({ id: z.string() });

describe('apiFetch', () => {
  it('sends X-Client and the Bearer token from secure storage', async () => {
    await setToken('secret-token');
    let seen: Headers | undefined;
    server.use(
      http.get(`${API_URL}/api/v1/me`, ({ request }) => {
        seen = request.headers;
        return HttpResponse.json({ id: 'u1' });
      }),
    );
    await expect(apiFetch('/api/v1/me', { schema })).resolves.toEqual({ id: 'u1' });
    expect(seen?.get('x-client')).toBe('mobile');
    expect(seen?.get('authorization')).toBe('Bearer secret-token');
  });

  it('sends no Authorization header without a token', async () => {
    let seen: Headers | undefined;
    server.use(
      http.get(`${API_URL}/api/v1/me`, ({ request }) => {
        seen = request.headers;
        return HttpResponse.json({ id: 'u1' });
      }),
    );
    await apiFetch('/api/v1/me', { schema });
    expect(seen?.get('authorization')).toBeNull();
    expect(seen?.get('x-client')).toBe('mobile');
  });

  it('sends a JSON body', async () => {
    let body: unknown;
    server.use(
      http.post(`${API_URL}/api/v1/things`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 't1' });
      }),
    );
    await apiFetch('/api/v1/things', { method: 'POST', body: { a: 1 }, schema });
    expect(body).toEqual({ a: 1 });
  });

  it('turns the error envelope into an ApiError', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/me`, () =>
        HttpResponse.json(
          { error: { code: 'unauthorized', message: 'Log in.', details: { why: 'x' } } },
          { status: 401 },
        ),
      ),
    );
    const error = await apiFetch('/api/v1/me', { schema }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: 'unauthorized',
      status: 401,
      message: 'Log in.',
      details: { why: 'x' },
    });
  });

  it('reports an unknown error body as http_error', async () => {
    server.use(http.get(`${API_URL}/api/v1/me`, () => new HttpResponse('oops', { status: 502 })));
    await expect(apiFetch('/api/v1/me', { schema })).rejects.toMatchObject({
      code: 'http_error',
      status: 502,
    });
  });

  it('rejects a response that does not match the schema', async () => {
    server.use(http.get(`${API_URL}/api/v1/me`, () => HttpResponse.json({ id: 5 })));
    await expect(apiFetch('/api/v1/me', { schema })).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });

  it('turns a network failure into network_error', async () => {
    server.use(http.get(`${API_URL}/api/v1/me`, () => HttpResponse.error()));
    await expect(apiFetch('/api/v1/me', { schema })).rejects.toMatchObject({
      code: 'network_error',
      status: 0,
    });
  });
});

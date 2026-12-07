import { API_URL, clearToken, setToken } from '@/lib/api';

import { errorMessage, sendWithFetch } from '../transport';

afterEach(async () => {
  jest.restoreAllMocks();
  await clearToken();
});

it('sends the operation as JSON with the token', async () => {
  await setToken('tok-1');
  const fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(null, { status: 204 }));
  const res = await sendWithFetch({
    id: 1,
    kind: 'activity',
    method: 'POST',
    path: '/api/v1/activities',
    body: { client_id: 'c1' },
    attempts: 0,
    nextAttemptAt: null,
  });
  expect(res.status).toBe(204);
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  expect(url).toBe(`${API_URL}/api/v1/activities`);
  expect(init).toMatchObject({ method: 'POST', body: '{"client_id":"c1"}' });
  expect(init?.headers).toMatchObject({
    Authorization: 'Bearer tok-1',
    'Content-Type': 'application/json',
  });
});

it('reads the API error message', () => {
  expect(errorMessage(422, JSON.stringify({ error: { code: 'x', message: 'Prea lung.' } }))).toBe(
    'Prea lung.',
  );
  expect(errorMessage(500, '')).toBe('Request failed (500).');
});

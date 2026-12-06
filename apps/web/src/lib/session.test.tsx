import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../test/server';
import { Wrapper } from '../test/render';
import { API_URL } from './api';
import { useSession } from './session';

describe('useSession', () => {
  it('e anonim la 401, fără eroare', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/auth/me`, () =>
        HttpResponse.json(
          { error: { code: 'unauthorized', message: 'Authentication required.', details: {} } },
          { status: 401 },
        ),
      ),
    );
    const { result } = renderHook(() => useSession(), { wrapper: Wrapper });
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('anonymous'));
    expect(result.current.error).toBeNull();
    expect(result.current.user).toBeNull();
  });

  it('e autentificat la 200', async () => {
    const user = { id: 'u1', display_name: 'Ana', locale: 'ro' };
    server.use(http.get(`${API_URL}/api/v1/auth/me`, () => HttpResponse.json(user)));
    const { result } = renderHook(() => useSession(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    expect(result.current.user).toEqual(user);
  });
});

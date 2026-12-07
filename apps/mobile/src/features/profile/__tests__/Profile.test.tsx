import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { getLocales } from 'expo-localization';
import { getItemAsync } from 'expo-secure-store';
import { http, HttpResponse } from 'msw';

import { createServer, ME } from '@/features/auth/testing';
import { API_URL, TOKEN_KEY, clearToken, setToken } from '@/lib/api';
import { loadPreferences } from '@/lib/preferences';
import { AppProviders } from '@/providers/AppProviders';

import { deviceStore, LocalAccountStoreContext, type LocalAccountStore } from '../localStore';
import { ProfileScreen } from '../ProfileScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn(), push: mockPush }) }));

const mockOpenURL = jest.fn<Promise<boolean>, [string]>(async () => true);
jest.mock('expo-linking', () => ({ openURL: (url: string) => mockOpenURL(url) }));

jest.mock(
  'react-native-safe-area-context',
  () =>
    jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default,
);

// The app keeps unused queries for a day; a timer that long would keep Jest running after the tests.
jest.mock('@/lib/query', () => {
  const actual = jest.requireActual<typeof import('@/lib/query')>('@/lib/query');
  return {
    ...actual,
    makeQueryClient: () => {
      const client = actual.makeQueryClient();
      client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, gcTime: 0 } });
      return client;
    },
  };
});

// The first render loads MSW and the whole screen; slow CI runners need more than 5 s.
jest.setTimeout(30_000);

const server = createServer();
beforeAll(() => server.listen());
beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getLocales).mockReturnValue([{ languageCode: 'ro' }] as never);
});
afterEach(async () => {
  server.resetHandlers();
  jest.clearAllMocks();
  await clearToken();
});
afterAll(() => server.close());

function fakeStore(pending: number): LocalAccountStore & { cleared: jest.Mock } {
  const cleared = jest.fn(async () => undefined);
  return { ...deviceStore, pendingCount: async () => pending, clearAccountData: cleared, cleared };
}

async function mount(store: LocalAccountStore = deviceStore) {
  return render(
    <AppProviders>
      <LocalAccountStoreContext.Provider value={store}>
        <ProfileScreen />
      </LocalAccountStoreContext.Provider>
    </AppProviders>,
  );
}

/** Signs in with a stored token; `/auth/me` answers with the user, `/auth/logout` with `status`. */
function signedIn(logoutStatus = 204): { logouts: Headers[] } {
  const logouts: Headers[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/auth/me`, ({ request }) =>
      request.headers.get('authorization') === 'Bearer tok-1'
        ? HttpResponse.json(ME)
        : HttpResponse.json({ error: { code: 'unauthorized', message: 'x' } }, { status: 401 }),
    ),
    http.post(`${API_URL}/api/v1/auth/logout`, ({ request }) => {
      logouts.push(request.headers);
      return logoutStatus === 204
        ? new HttpResponse(null, { status: 204 })
        : HttpResponse.json(
            { error: { code: 'internal', message: 'x' } },
            { status: logoutStatus },
          );
    }),
  );
  return { logouts };
}

describe('ProfileScreen', () => {
  it('loads the name and email of the signed-in user', async () => {
    await setToken('tok-1');
    signedIn();
    await mount();
    expect(await screen.findByText('Ana Munteanu')).toBeTruthy();
    expect(screen.getByText('ana@example.com')).toBeTruthy();
  });

  it('offers to sign in when there is no session', async () => {
    await mount();
    await waitFor(() => expect(screen.getByText(/Nu ești conectat\./)).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Intră în cont' }));
    expect(mockPush).toHaveBeenCalledWith('/login');
    expect(screen.queryByRole('button', { name: 'Ieși' })).toBeNull();
  });

  it('keeps the theme and the battery saver after the app restarts', async () => {
    const first = await mount();
    await fireEvent.press(await screen.findByRole('radio', { name: 'Soare' }));
    const toggle = await screen.findByLabelText('Economie de baterie');
    await waitFor(() => expect(toggle.props.disabled).toBeFalsy());
    await fireEvent(toggle, 'valueChange', true);
    await waitFor(async () => expect(await deviceStore.getBatterySaver()).toBe(true));
    await waitFor(async () => expect((await loadPreferences()).theme).toBe('sun'));
    await first.unmount();

    await mount();
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: '✓ Soare' }).props.accessibilityState).toEqual({
        selected: true,
      }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Economie de baterie').props.value).toBe(true),
    );
  });

  it('opens the account data page on the web for "My data" and "Delete account"', async () => {
    await setToken('tok-1');
    signedIn();
    await mount();
    await fireEvent.press(await screen.findByRole('button', { name: 'Datele mele' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Șterge contul' }));
    await waitFor(() => expect(mockOpenURL).toHaveBeenCalledTimes(2));
    expect(mockOpenURL).toHaveBeenNthCalledWith(1, 'http://localhost:3000/account/data');
    expect(mockOpenURL).toHaveBeenNthCalledWith(2, 'http://localhost:3000/account/data');
  });

  it('warns about unsent items before signing out', async () => {
    await setToken('tok-1');
    const { logouts } = signedIn();
    const store = fakeStore(3);
    await mount(store);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ieși' }));

    expect(
      await screen.findByText(/Ai 3 elemente netrimise\. Dacă ieși acum, se pierd\./),
    ).toBeTruthy();
    expect(logouts).toHaveLength(0);

    await fireEvent.press(screen.getByRole('button', { name: 'Anulează' }));
    expect(screen.queryByText(/elemente netrimise/)).toBeNull();
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBe('tok-1');

    await fireEvent.press(screen.getByRole('button', { name: 'Ieși' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Ieși oricum' }));
    expect(await screen.findByText(/Nu ești conectat\./)).toBeTruthy();
    expect(logouts).toHaveLength(1);
    expect(logouts[0]?.get('authorization')).toBe('Bearer tok-1');
    expect(store.cleared).toHaveBeenCalledTimes(1);
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBeNull();
  });

  it('signs out at once when nothing is waiting to be sent', async () => {
    await setToken('tok-1');
    const { logouts } = signedIn();
    const store = fakeStore(0);
    await mount(store);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ieși' }));
    expect(await screen.findByText(/Nu ești conectat\./)).toBeTruthy();
    expect(screen.queryByText(/netrimis/)).toBeNull();
    expect(logouts).toHaveLength(1);
    expect(store.cleared).toHaveBeenCalledTimes(1);
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBeNull();
  });

  it('stays signed in and shows an error when the session cannot be revoked', async () => {
    await setToken('tok-1');
    signedIn(500);
    const store = fakeStore(0);
    await mount(store);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ieși' }));
    expect(await screen.findByText(/Nu am putut închide sesiunea/)).toBeTruthy();
    expect(screen.getByText('Ana Munteanu')).toBeTruthy();
    expect(store.cleared).not.toHaveBeenCalled();
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBe('tok-1');
  });
});

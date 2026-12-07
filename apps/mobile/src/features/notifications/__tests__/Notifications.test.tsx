import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { getItemAsync } from 'expo-secure-store';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';

import { WEB_URL } from '@/features/auth/config';
import { createServer, makeTestQueryClient, ME, TestProviders } from '@/features/auth/testing';
import { API_URL, clearToken, setToken } from '@/lib/api';
import { DEFAULT_PREFERENCES } from '@/lib/preferences';
import { paletteFor } from '@/lib/theme';
import { PreferencesContext } from '@/providers/preferences';

import { ANDROID_CHANNELS } from '../config';
import { NotificationsLifecycle, setupAndroidChannels } from '../lifecycle';
import { resolveNotificationUrl } from '../links';
import { NotificationsSection } from '../NotificationsSection';
import { PermissionOffer } from '../PermissionOffer';
import {
  logoutWithPush,
  PUSH_TOKEN_KEY,
  registerPushDevice,
  resetRegistrationStatus,
} from '../registration';

type Listener = (response: unknown) => void;
const mockListeners: Listener[] = [];
let mockLastResponse: unknown = null;
let mockPermission = { granted: false, status: 'undetermined', canAskAgain: true };

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 5, HIGH: 6 },
  getPermissionsAsync: jest.fn(async () => mockPermission),
  requestPermissionsAsync: jest.fn(async () => mockPermission),
  getExpoPushTokenAsync: jest.fn(async () => ({ type: 'expo', data: 'ExponentPushToken[abc]' })),
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  getLastNotificationResponse: jest.fn(() => mockLastResponse),
  clearLastNotificationResponse: jest.fn(() => {
    mockLastResponse = null;
  }),
  addNotificationResponseReceivedListener: jest.fn((listener: Listener) => {
    mockListeners.push(listener);
    return { remove: () => mockListeners.splice(mockListeners.indexOf(listener), 1) };
  }),
}));

let mockProjectId: string | undefined = 'project-1';
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockProjectId ? { eas: { projectId: mockProjectId } } : {} };
    },
    easConfig: null,
  },
}));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }));

const mockOpenURL = jest.fn<Promise<boolean>, [string]>(async () => true);
const mockOpenSettings = jest.fn(async () => undefined);
jest.mock('expo-linking', () => ({
  openURL: (url: string) => mockOpenURL(url),
  openSettings: () => mockOpenSettings(),
}));

jest.setTimeout(30_000);

const server = createServer();
beforeAll(() => server.listen());
beforeEach(async () => {
  await AsyncStorage.clear();
  mockPermission = { granted: false, status: 'undetermined', canAskAgain: true };
  mockProjectId = 'project-1';
  mockLastResponse = null;
  mockListeners.length = 0;
  resetRegistrationStatus();
});
afterEach(async () => {
  server.resetHandlers();
  jest.clearAllMocks();
  await clearToken();
});
afterAll(() => server.close());

const PREFS = {
  alerts_saved_trails: true,
  trip_plan: true,
  community_replies: true,
  product_news: false,
  channels: { push: true, email: true },
};

interface Calls {
  devices: { body: unknown; auth: string | null }[];
  deleted: { token: string; auth: string | null }[];
  logouts: number;
  patches: unknown[];
}

/** A signed-in user; records what the app sends about devices and preferences. */
async function signedIn(): Promise<Calls> {
  await setToken('tok-1');
  const calls: Calls = { devices: [], deleted: [], logouts: 0, patches: [] };
  server.use(
    http.get(`${API_URL}/api/v1/auth/me`, () => HttpResponse.json(ME)),
    http.post(`${API_URL}/api/v1/me/devices`, async ({ request }) => {
      calls.devices.push({
        body: await request.json(),
        auth: request.headers.get('authorization'),
      });
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(`${API_URL}/api/v1/me/devices/:token`, ({ request, params }) => {
      calls.deleted.push({
        token: String(params.token),
        auth: request.headers.get('authorization'),
      });
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${API_URL}/api/v1/auth/logout`, () => {
      calls.logouts += 1;
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${API_URL}/api/v1/me/notification-preferences`, () => HttpResponse.json(PREFS)),
    http.patch(`${API_URL}/api/v1/me/notification-preferences`, async ({ request }) => {
      const patch = (await request.json()) as Record<string, unknown>;
      calls.patches.push(patch);
      return HttpResponse.json({ ...PREFS, ...patch });
    }),
  );
  return calls;
}

const RO_PREFERENCES = {
  preferences: DEFAULT_PREFERENCES,
  locale: 'ro' as const,
  theme: 'light' as const,
  palette: paletteFor('light'),
  update() {},
};

async function mount(ui: ReactNode) {
  const client = makeTestQueryClient();
  return render(
    <PreferencesContext.Provider value={RO_PREFERENCES}>
      <TestProviders client={client}>{ui}</TestProviders>
    </PreferencesContext.Provider>,
  );
}

function tap(url: unknown): void {
  const response = { notification: { request: { content: { data: { url } } } } };
  mockListeners.forEach((listener) => listener(response));
}

describe('permission', () => {
  it('is never asked at start-up, even when signed in', async () => {
    const calls = await signedIn();
    await mount(<NotificationsLifecycle />);
    await waitFor(() => expect(Notifications.getPermissionsAsync).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(calls.devices).toHaveLength(0);
  });

  it.each([
    ['first_saved_trail', 'Vrei să afli dacă apare o alertă pe traseele salvate?'],
    ['trip_plan_confirmed', 'Vrei să primești notificări despre planul de tură?'],
  ] as const)('is asked after %s and then registers the device', async (context, question) => {
    const calls = await signedIn();
    const onDone = jest.fn();
    await mount(<PermissionOffer context={context} onDone={onDone} />);
    expect(await screen.findByText(question)).toBeTruthy();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();

    mockPermission = { granted: true, status: 'granted', canAskAgain: true };
    fireEvent.press(screen.getByRole('button', { name: 'Da, trimite-mi notificări' }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith('granted'));
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(calls.devices).toEqual([
      {
        body: { expo_push_token: 'ExponentPushToken[abc]', platform: 'ios', locale: 'ro' },
        auth: 'Bearer tok-1',
      },
    ]);
    expect(screen.queryByText(question)).toBeNull();
  });

  it('respects "Not now" and does not offer again in the same context', async () => {
    const onDone = jest.fn();
    await mount(<PermissionOffer context="first_saved_trail" onDone={onDone} />);
    fireEvent.press(await screen.findByRole('button', { name: 'Nu acum' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('declined'));

    const again = jest.fn();
    await mount(<PermissionOffer context="first_saved_trail" onDone={again} />);
    await waitFor(() => expect(again).toHaveBeenCalledWith('skipped'));
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('is not asked again once the phone refused it', async () => {
    mockPermission = { granted: false, status: 'denied', canAskAgain: false };
    const onDone = jest.fn();
    await mount(<PermissionOffer context="trip_plan_confirmed" onDone={onDone} />);
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('skipped'));
    expect(screen.queryByText('Nu acum')).toBeNull();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('device token', () => {
  it('is registered after sign-in when notifications are allowed', async () => {
    mockPermission = { granted: true, status: 'granted', canAskAgain: true };
    const calls = await signedIn();
    await mount(<NotificationsLifecycle />);
    await waitFor(() => expect(calls.devices).toHaveLength(1));
    expect(calls.devices[0]?.auth).toBe('Bearer tok-1');
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'project-1' });
    expect(await getItemAsync(PUSH_TOKEN_KEY)).toBe('ExponentPushToken[abc]');
  });

  it('is not registered while signed out', async () => {
    mockPermission = { granted: true, status: 'granted', canAskAgain: true };
    const calls: unknown[] = [];
    server.use(
      http.post(`${API_URL}/api/v1/me/devices`, () => {
        calls.push(1);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await mount(<NotificationsLifecycle />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).toHaveLength(0);
  });

  it('is deleted on sign-out, before the session ends', async () => {
    mockPermission = { granted: true, status: 'granted', canAskAgain: true };
    const calls = await signedIn();
    await registerPushDevice('ro');

    await logoutWithPush();

    expect(calls.deleted).toEqual([{ token: 'ExponentPushToken[abc]', auth: 'Bearer tok-1' }]);
    expect(calls.logouts).toBe(1);
    expect(await getItemAsync(PUSH_TOKEN_KEY)).toBeNull();
    expect(await getItemAsync('montaro_token')).toBeNull();
  });

  it('keeps the session when the device cannot be deleted', async () => {
    mockPermission = { granted: true, status: 'granted', canAskAgain: true };
    const calls = await signedIn();
    await registerPushDevice('ro');
    server.use(
      http.delete(`${API_URL}/api/v1/me/devices/:token`, () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );

    await expect(logoutWithPush()).rejects.toThrow();
    expect(calls.logouts).toBe(0);
    expect(await getItemAsync('montaro_token')).toBe('tok-1');
  });

  it('reports a build without a push project instead of pretending', async () => {
    mockPermission = { granted: true, status: 'granted', canAskAgain: true };
    mockProjectId = undefined;
    await signedIn();
    expect(await registerPushDevice('ro')).toBe('not_configured');
    await mount(<NotificationsSection />);
    expect(
      await screen.findByText(/nu sunt disponibile în această versiune a aplicației/),
    ).toBeTruthy();
  });
});

describe('tapping a notification', () => {
  it.each([
    [`${WEB_URL}/trails/vf-omu`, '/trail/vf-omu'],
    [`${WEB_URL}/en/trails/vf-omu?from=push`, '/trail/vf-omu'],
    ['montaro://trail/creasta-fagarasului', '/trail/creasta-fagarasului'],
  ])('opens %s in the app at %s', async (url, path) => {
    await mount(<NotificationsLifecycle />);
    await waitFor(() => expect(mockListeners).toHaveLength(1));
    tap(url);
    expect(mockPush).toHaveBeenCalledWith(path);
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it('opens trip plans and other pages in the browser', async () => {
    await mount(<NotificationsLifecycle />);
    await waitFor(() => expect(mockListeners).toHaveLength(1));
    tap(`${WEB_URL}/plan`);
    tap('https://example.org/info');
    expect(mockOpenURL.mock.calls).toEqual([[`${WEB_URL}/plan`], ['https://example.org/info']]);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('opens the notification that started the app', async () => {
    mockLastResponse = {
      notification: { request: { content: { data: { url: `${WEB_URL}/trails/ciucas` } } } },
    };
    await mount(<NotificationsLifecycle />);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/trail/ciucas'));
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('ignores links that are not web or app links', () => {
    expect(resolveNotificationUrl('javascript:alert(1)')).toBeNull();
    expect(resolveNotificationUrl(undefined)).toBeNull();
    expect(resolveNotificationUrl('montaro://settings')).toBeNull();
  });
});

describe('Android channels', () => {
  it('creates "alerts" with high importance and "general"', async () => {
    await setupAndroidChannels({ alerts: 'Alerte', general: 'Generale' }, 'android');
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      ANDROID_CHANNELS.alerts,
      {
        name: 'Alerte',
        importance: Notifications.AndroidImportance.HIGH,
      },
    );
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      ANDROID_CHANNELS.general,
      { name: 'Generale', importance: Notifications.AndroidImportance.DEFAULT },
    );
  });

  it('creates none on iOS', async () => {
    await setupAndroidChannels({ alerts: 'Alerte', general: 'Generale' }, 'ios');
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe('profile', () => {
  it('says notifications are off in the phone settings and links there', async () => {
    mockPermission = { granted: false, status: 'denied', canAskAgain: false };
    await mount(<NotificationsSection />);
    expect(
      await screen.findByText(/Notificările sunt oprite din setările telefonului\./),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole('link', { name: 'Deschide setările telefonului' }));
    await waitFor(() => expect(mockOpenSettings).toHaveBeenCalled());
  });

  it('shows no such message while notifications are allowed', async () => {
    mockPermission = { granted: true, status: 'granted', canAskAgain: true };
    await mount(<NotificationsSection />);
    await waitFor(() => expect(Notifications.getPermissionsAsync).toHaveBeenCalled());
    expect(screen.queryByText(/oprite din setările telefonului/)).toBeNull();
  });

  it('loads and saves the preferences of a signed-in user', async () => {
    const calls = await signedIn();
    await mount(<NotificationsSection />);
    const news = await screen.findByLabelText('Noutăți Montaro');
    expect(news.props.value).toBe(false);
    fireEvent(news, 'valueChange', true);
    await waitFor(() => expect(calls.patches).toEqual([{ product_news: true }]));
    await waitFor(() => expect(screen.getByLabelText('Noutăți Montaro').props.value).toBe(true));
  });

  it('shows an error when the preferences cannot be loaded', async () => {
    await signedIn();
    server.use(
      http.get(`${API_URL}/api/v1/me/notification-preferences`, () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    await mount(<NotificationsSection />);
    expect(await screen.findByText(/Nu am putut încărca preferințele/)).toBeTruthy();
  });
});

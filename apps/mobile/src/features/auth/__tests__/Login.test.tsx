import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { getItemAsync } from 'expo-secure-store';
import { http, HttpResponse } from 'msw';

import { API_URL, TOKEN_KEY, clearToken } from '@/lib/api';

import { LoginScreen } from '../LoginScreen';
import { ME_QUERY_KEY } from '../session';
import { createServer, makeTestQueryClient, ME, TestProviders } from '../testing';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace, push: jest.fn() }) }));

const mockOpenURL = jest.fn<Promise<boolean>, [string]>(async () => true);
jest.mock('expo-linking', () => ({ openURL: (url: string) => mockOpenURL(url) }));

jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));

const mockGooglePrompt = jest.fn();
jest.mock('expo-auth-session/providers/google', () => ({
  useIdTokenAuthRequest: () => [{ url: 'https://accounts.google.test' }, null, mockGooglePrompt],
}));

const mockAppleSignIn = jest.fn();
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  isAvailableAsync: jest.fn(async () => true),
  signInAsync: (options: unknown) => mockAppleSignIn(options),
  formatFullName: (name: { givenName: string | null; familyName: string | null }) =>
    [name.givenName, name.familyName].filter(Boolean).join(' '),
}));

jest.mock('../config', () => ({
  ...jest.requireActual<typeof import('../config')>('../config'),
  GOOGLE_CLIENT_IDS: { iosClientId: 'ios', androidClientId: 'android', webClientId: 'web' },
}));

// The first render loads MSW and the whole screen; slow CI runners need more than 5 s.
jest.setTimeout(30_000);

const server = createServer();
beforeAll(() => server.listen());
afterEach(async () => {
  server.resetHandlers();
  jest.clearAllMocks();
  await clearToken();
});
afterAll(() => server.close());

async function renderLogin() {
  const client = makeTestQueryClient();
  await render(
    <TestProviders client={client}>
      <LoginScreen />
    </TestProviders>,
  );
  return client;
}

async function fillLogin(email = 'ana@example.com', password = 'parola-buna-123'): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText('E-mail'), email);
  await fireEvent.changeText(screen.getByLabelText('Parolă'), password);
}

async function submitLogin(): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name: 'Intră în cont' }));
}

function loginFails(status: number, code: string): void {
  server.use(
    http.post(`${API_URL}/api/v1/auth/login`, () =>
      HttpResponse.json({ error: { code, message: code, details: {} } }, { status }),
    ),
  );
}

describe('LoginScreen with email and password', () => {
  it('saves the token, loads the profile and never stores the password', async () => {
    let seen: { headers: Headers; body: unknown } | undefined;
    server.use(
      http.post(`${API_URL}/api/v1/auth/login`, async ({ request }) => {
        seen = { headers: request.headers, body: await request.json() };
        return HttpResponse.json({ user: ME, token: 'tok-email' });
      }),
    );
    const client = await renderLogin();
    await fillLogin();
    await submitLogin();

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/profile'));
    expect(seen?.headers.get('x-client')).toBe('mobile');
    expect(seen?.body).toEqual({ email: 'ana@example.com', password: 'parola-buna-123' });
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBe('tok-email');
    expect(client.getQueryData(ME_QUERY_KEY)).toEqual(ME);
    expect(screen.getByLabelText('Parolă').props.value).toBe('');
  });

  it('shows a message for invalid_credentials', async () => {
    loginFails(401, 'invalid_credentials');
    await renderLogin();
    await fillLogin();
    await submitLogin();
    expect(await screen.findByText(/E-mailul sau parola nu sunt corecte\./)).toBeTruthy();
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('shows a message and a resend button for email_not_verified', async () => {
    loginFails(403, 'email_not_verified');
    let resentTo: unknown;
    server.use(
      http.post(`${API_URL}/api/v1/auth/resend-verification`, async ({ request }) => {
        resentTo = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await renderLogin();
    await fillLogin();
    await submitLogin();
    expect(await screen.findByText(/Adresa de e-mail nu e verificată încă/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Retrimite e-mailul' }));
    expect(await screen.findByText(/i-am trimis un e-mail nou/)).toBeTruthy();
    expect(resentTo).toEqual({ email: 'ana@example.com' });
  });

  it('shows a message for rate_limited', async () => {
    loginFails(429, 'rate_limited');
    await renderLogin();
    await fillLogin();
    await submitLogin();
    expect(await screen.findByText(/Prea multe încercări/)).toBeTruthy();
  });

  it('validates the form before calling the API', async () => {
    await renderLogin();
    await fillLogin('nu-e-email', '');
    await submitLogin();
    expect(await screen.findByText(/Adresa de e-mail nu pare corectă\./)).toBeTruthy();
    expect(screen.getByText(/Scrie parola\./)).toBeTruthy();
  });

  it('opens the website page for a forgotten password', async () => {
    await renderLogin();
    await fireEvent.press(screen.getByRole('link', { name: 'Ai uitat parola?' }));
    await waitFor(() =>
      expect(mockOpenURL).toHaveBeenCalledWith('http://localhost:3000/en/forgot-password'),
    );
  });
});

describe('LoginScreen registration', () => {
  it('registers in the app with the accepted terms, then asks to verify the email', async () => {
    let body: unknown;
    server.use(
      http.post(`${API_URL}/api/v1/auth/register`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    await renderLogin();
    await fireEvent.press(screen.getByRole('link', { name: 'Creează un cont' }));
    await fireEvent.changeText(screen.getByLabelText('Nume afișat'), 'Ana');
    await fillLogin('ana@example.com', 'o-parola-lunga');
    await fireEvent.press(screen.getByRole('button', { name: 'Creează contul' }));
    expect(await screen.findByText(/trebuie să accepți Termenii/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByRole('button', { name: 'Creează contul' }));
    expect(await screen.findByText('Verifică-ți e-mailul')).toBeTruthy();
    expect(body).toEqual({
      email: 'ana@example.com',
      password: 'o-parola-lunga',
      display_name: 'Ana',
      locale: 'en',
      accepted_terms_version: '1',
    });
  });
});

describe('LoginScreen with Google and Apple', () => {
  it('sends the Google id_token to the mobile Google endpoint', async () => {
    mockGooglePrompt.mockResolvedValue({ type: 'success', params: { id_token: 'google-id' } });
    let body: unknown;
    server.use(
      http.post(`${API_URL}/api/v1/auth/oauth/google/token`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: ME, token: 'tok-google' });
      }),
    );
    await renderLogin();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuă cu Google' }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/profile'));
    expect(body).toEqual({ id_token: 'google-id' });
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBe('tok-google');
  });

  it('does nothing when the Google screen is closed', async () => {
    mockGooglePrompt.mockResolvedValue({ type: 'dismiss' });
    await renderLogin();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuă cu Google' }));
    await waitFor(() => expect(mockGooglePrompt).toHaveBeenCalled());
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends the Apple identity token and name to the mobile Apple endpoint', async () => {
    mockAppleSignIn.mockResolvedValue({
      identityToken: 'apple-id',
      fullName: { givenName: 'Ana', familyName: 'Munteanu' },
    });
    let body: unknown;
    server.use(
      http.post(`${API_URL}/api/v1/auth/oauth/apple/token`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: ME, token: 'tok-apple' });
      }),
    );
    await renderLogin();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continuă cu Apple' }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/profile'));
    expect(body).toEqual({ identity_token: 'apple-id', full_name: 'Ana Munteanu' });
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBe('tok-apple');
  });

  it('shows provider_not_configured from the API', async () => {
    mockGooglePrompt.mockResolvedValue({ type: 'success', params: { id_token: 'google-id' } });
    server.use(
      http.post(`${API_URL}/api/v1/auth/oauth/google/token`, () =>
        HttpResponse.json(
          { error: { code: 'provider_not_configured', message: 'x', details: {} } },
          { status: 503 },
        ),
      ),
    );
    await renderLogin();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuă cu Google' }));
    expect(await screen.findByText(/nu e disponibilă acum/)).toBeTruthy();
    await expect(getItemAsync(TOKEN_KEY)).resolves.toBeNull();
  });
});

import * as AppleAuthentication from 'expo-apple-authentication';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useTranslations } from 'use-intl';

import { ApiError } from '@/lib/api';

import { signInWithApple, signInWithGoogle, type Me } from './client';
import { GOOGLE_CLIENT_IDS } from './config';
import { Button } from './ui';

// Closes the browser tab that Google redirects back to.
WebBrowser.maybeCompleteAuthSession();

export interface OAuthProps {
  disabled: boolean;
  onStart(): void;
  onSuccess(user: Me): void;
  onError(error: unknown): void;
  /** Called when the user closes the provider's screen without signing in. */
  onCancel(): void;
}

const NOT_CONFIGURED = new ApiError(
  'provider_not_configured',
  503,
  'Google sign-in is not configured in this build.',
);

function googleConfigured(): boolean {
  const ids = GOOGLE_CLIENT_IDS;
  if (Platform.OS === 'ios') return Boolean(ids.iosClientId);
  if (Platform.OS === 'android') return Boolean(ids.androidClientId);
  return Boolean(ids.webClientId);
}

function ConfiguredGoogleButton(props: OAuthProps): ReactNode {
  const t = useTranslations('mobile-auth');
  const [request, , promptAsync] = Google.useIdTokenAuthRequest(GOOGLE_CLIENT_IDS);

  async function start(): Promise<void> {
    props.onStart();
    try {
      const result = await promptAsync();
      if (result.type !== 'success') {
        if (result.type === 'error') {
          // Google answered with an error (wrong client id, redirect or app fingerprint): say so,
          // and keep its code in the log, instead of a vague "try again" (#1315).
          const code = result.error?.code ?? result.params.error ?? 'unknown';
          console.warn(`Google sign-in failed: ${code}`, result.error?.message ?? '');
          props.onError(new ApiError('oauth_provider_error', 400, `Google: ${code}`));
        } else props.onCancel();
        return;
      }
      const idToken = result.params.id_token;
      if (!idToken) throw new ApiError('oauth_token_invalid', 401, 'Google returned no id_token.');
      props.onSuccess(await signInWithGoogle(idToken));
    } catch (error) {
      props.onError(error);
    }
  }

  return (
    <Button
      variant="secondary"
      label={t('oauth.google')}
      disabled={props.disabled || !request}
      onPress={() => void start()}
    />
  );
}

/** "Continue with Google": gets an id_token with expo-auth-session and sends it to the API. */
export function GoogleButton(props: OAuthProps): ReactNode {
  const t = useTranslations('mobile-auth');
  if (googleConfigured()) return <ConfiguredGoogleButton {...props} />;
  return (
    <Button
      variant="secondary"
      label={t('oauth.google')}
      disabled={props.disabled}
      onPress={() => props.onError(NOT_CONFIGURED)}
    />
  );
}

function appleFullName(
  name: AppleAuthentication.AppleAuthenticationFullName | null,
): string | null {
  if (!name) return null;
  const formatted = AppleAuthentication.formatFullName(name).trim();
  return formatted || null;
}

/** "Continue with Apple": iOS only, shown when the device supports Sign in with Apple. */
export function AppleButton(props: OAuthProps): ReactNode {
  const t = useTranslations('mobile-auth');
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    AppleAuthentication.isAvailableAsync()
      .then((value) => active && setAvailable(value))
      .catch(() => active && setAvailable(false));
    return () => {
      active = false;
    };
  }, []);

  if (!available) return null;

  async function start(): Promise<void> {
    props.onStart();
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        throw new ApiError('oauth_token_invalid', 401, 'Apple returned no identity token.');
      }
      props.onSuccess(
        await signInWithApple(credential.identityToken, appleFullName(credential.fullName)),
      );
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ERR_REQUEST_CANCELED') {
        props.onCancel();
        return;
      }
      props.onError(error);
    }
  }

  return (
    <Button
      variant="secondary"
      label={t('oauth.apple')}
      disabled={props.disabled}
      onPress={() => void start()}
    />
  );
}

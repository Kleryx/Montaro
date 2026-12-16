import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText, StatusIcon } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { login, register, resendVerification, type Me } from './client';
import { webUrl } from './config';
import { errorKey } from './errors';
import { AppleButton, GoogleButton } from './oauth';
import { useSetMe } from './session';
import { Button, Field, Notice } from './ui';

type Mode = 'login' | 'register' | 'verify';
type Message = { tone: 'error' | 'info'; key: string; values?: Record<string, string> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function TermsCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange(value: boolean): void;
  label: string;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={() => onChange(!checked)}
      style={styles.checkbox}
    >
      <View style={[styles.box, { borderColor: palette['border-strong'] }]}>
        {checked ? <StatusIcon glyph="✓" color={palette.text} size={18} /> : null}
      </View>
      <Text style={[styles.flex, { color: palette.text }]}>{label}</Text>
    </Pressable>
  );
}

/** Sign in with email and password, Google or Apple; registration; "forgot password" on the web. */
export function LoginScreen(): ReactNode {
  const t = useTranslations('mobile-auth');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const setMe = useSetMe();

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [canResend, setCanResend] = useState(false);

  function fail(error: unknown): void {
    setBusy(false);
    setMessage({ tone: 'error', key: errorKey(error) });
  }

  function signedIn(user: Me): void {
    setPassword('');
    setBusy(false);
    setMe(user);
    router.replace('/profile');
  }

  function switchMode(next: Mode): void {
    setMode(next);
    setMessage(null);
    setFieldErrors({});
    setCanResend(false);
  }

  async function openWeb(path: string): Promise<void> {
    try {
      await Linking.openURL(webUrl(path, locale));
    } catch {
      setMessage({ tone: 'error', key: 'errors.open_link_failed' });
    }
  }

  function validate(): boolean {
    const errors: Record<string, string> = {};
    if (!EMAIL.test(email.trim())) errors.email = t('validation.email_invalid');
    if (mode === 'login') {
      if (!password) errors.password = t('validation.password_required');
    } else {
      if (password.length < 10 || password.length > 128) {
        errors.password = t('validation.password_length');
      }
      const name = displayName.trim();
      if (name.length < 2 || name.length > 50) errors.displayName = t('validation.name_length');
      if (!terms) errors.terms = t('validation.terms_required');
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function submit(): Promise<void> {
    setMessage(null);
    setCanResend(false);
    if (!validate()) return;
    setBusy(true);
    try {
      if (mode === 'login') {
        signedIn(await login(email.trim(), password));
        return;
      }
      await register({
        email: email.trim(),
        password,
        display_name: displayName.trim(),
        locale,
      });
      setPassword('');
      setBusy(false);
      switchMode('verify');
    } catch (error) {
      fail(error);
      if (errorKey(error) === 'errors.email_not_verified') setCanResend(true);
    }
  }

  async function resend(): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      await resendVerification(email.trim());
      setBusy(false);
      setMessage({ tone: 'info', key: 'verify.resent' });
    } catch (error) {
      fail(error);
    }
  }

  const oauth = {
    disabled: busy,
    onStart: () => {
      setMessage(null);
      setBusy(true);
    },
    onSuccess: signedIn,
    onError: fail,
    onCancel: () => setBusy(false),
  };

  const notice = message ? (
    <Notice tone={message.tone}>{t(message.key, message.values)}</Notice>
  ) : null;

  if (mode === 'verify') {
    return (
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
          {t('verify.title')}
        </Text>
        <Text style={{ color: palette.text }}>{t('verify.sent', { email: email.trim() })}</Text>
        {notice}
        <Button
          variant="secondary"
          label={busy ? t('verify.resending') : t('verify.resend')}
          disabled={busy}
          onPress={() => void resend()}
        />
        <Button label={t('verify.backToLogin')} onPress={() => switchMode('login')} />
      </ScrollView>
    );
  }

  const isLogin = mode === 'login';
  const submitLabel = isLogin
    ? t(busy ? 'login.submitting' : 'login.submit')
    : t(busy ? 'register.submitting' : 'register.submit');

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t(isLogin ? 'login.title' : 'register.title')}
      </Text>
      {isLogin ? null : <Text style={{ color: palette['text-muted'] }}>{t('register.intro')}</Text>}
      {notice}
      {canResend ? (
        <Button
          variant="secondary"
          label={t('verify.resend')}
          disabled={busy}
          onPress={() => void resend()}
        />
      ) : null}

      {isLogin ? null : (
        <Field
          label={t('fields.displayName')}
          value={displayName}
          onChangeText={setDisplayName}
          autoComplete="name"
          textContentType="name"
          maxLength={50}
          error={fieldErrors.displayName}
        />
      )}
      <Field
        label={t('fields.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType={isLogin ? 'username' : 'emailAddress'}
        error={fieldErrors.email}
      />
      <Field
        label={t('fields.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={isLogin ? 'current-password' : 'new-password'}
        textContentType={isLogin ? 'password' : 'newPassword'}
        maxLength={128}
        hint={isLogin ? undefined : t('fields.passwordHint')}
        error={fieldErrors.password}
      />
      {isLogin ? (
        <Button
          variant="link"
          label={t('login.forgot')}
          onPress={() => void openWeb('/forgot-password')}
        />
      ) : (
        <View style={styles.group}>
          <TermsCheckbox checked={terms} onChange={setTerms} label={t('register.terms')} />
          {fieldErrors.terms ? (
            <IconText glyph="⚠" style={{ color: palette['critical-text'] }}>
              {fieldErrors.terms}
            </IconText>
          ) : null}
          <Button
            variant="link"
            label={t('register.readTerms')}
            onPress={() => void openWeb('/legal/terms')}
          />
          <Button
            variant="link"
            label={t('register.readPrivacy')}
            onPress={() => void openWeb('/legal/privacy')}
          />
        </View>
      )}
      <Button label={submitLabel} disabled={busy} onPress={() => void submit()} />

      <Text style={[styles.or, { color: palette['text-muted'] }]}>{t('login.or')}</Text>
      <GoogleButton {...oauth} />
      <AppleButton {...oauth} />
      <Text style={{ color: palette['text-muted'] }}>{t('oauth.terms')}</Text>

      <View style={styles.switch}>
        <Text style={{ color: palette.text }}>
          {t(isLogin ? 'login.noAccount' : 'register.haveAccount')}
        </Text>
        <Button
          variant="link"
          label={t(isLogin ? 'login.register' : 'register.login')}
          onPress={() => switchMode(isLogin ? 'register' : 'login')}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  group: { gap: 4 },
  checkbox: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  box: {
    width: 28,
    height: 28,
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  or: { textAlign: 'center' },
  switch: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
});

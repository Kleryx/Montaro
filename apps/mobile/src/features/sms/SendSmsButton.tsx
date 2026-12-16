import { TOUCH_TARGET } from '@montaro/tokens';
import * as Clipboard from 'expo-clipboard';
import * as SMS from 'expo-sms';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import type { StoredPosition } from '../emergency/position';
import { buildSmsMessage } from './message';
import { normalizePhone } from './phone';
import { addRecent, readRecent, saveRecent } from './recent';
import { IconText } from '@/components/ui/StatusIcon';

type Status = 'idle' | 'invalid' | 'sent' | 'cancelled' | 'copied' | 'failed';

/** Opens the SMS composer with the position. The user taps "Send" in the messages app. */
export function SendSmsButton({
  position,
  onRetryPosition,
}: {
  position: StoredPosition | null;
  /** Asks the screen to look for the GPS position again. */
  onRetryPosition?: () => void;
}): ReactNode {
  const t = useTranslations('mobile-sms');
  const { palette } = usePreferences();
  const [number, setNumber] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [smsAvailable, setSmsAvailable] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status>('idle');

  useEffect(() => {
    let active = true;
    void readRecent().then((list) => active && setRecent(list));
    SMS.isAvailableAsync()
      .then((ok) => active && setSmsAvailable(ok))
      .catch(() => active && setSmsAvailable(false));
    return () => {
      active = false;
    };
  }, []);

  const message = buildSmsMessage(
    position,
    {
      withPosition: (values) => t('message.withPosition', values),
      withoutPosition: () => t('message.withoutPosition'),
    },
    t('message.unknownAccuracy'),
  );

  async function remember(normalized: string): Promise<void> {
    const next = addRecent(recent, normalized);
    setRecent(next);
    await saveRecent(next);
  }

  async function send(): Promise<void> {
    const normalized = normalizePhone(number);
    if (normalized === null) {
      setStatus('invalid');
      return;
    }
    try {
      const { result } = await SMS.sendSMSAsync([normalized], message);
      if (result === 'cancelled') {
        setStatus('cancelled');
        return;
      }
      await remember(normalized);
      setStatus('sent');
    } catch {
      setStatus('failed');
    }
  }

  async function copy(): Promise<void> {
    try {
      const ok = await Clipboard.setStringAsync(message);
      setStatus(ok ? 'copied' : 'failed');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <View
      style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('title')}
      </Text>
      <Text style={{ color: palette.text }}>{t('explanation')}</Text>

      {position === null ? (
        <>
          <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['warning-text'] }}>
            {t('noPosition')}
          </IconText>
          {onRetryPosition ? (
            <Button label={t('retry')} onPress={onRetryPosition} />
          ) : null}
        </>
      ) : null}

      <Text style={{ color: palette['text-muted'] }}>{t('messageLabel')}</Text>
      <Text selectable style={{ color: palette.text }}>
        {message}
      </Text>

      {smsAvailable === false ? (
        <>
          <Text style={{ color: palette.text }}>{t('unavailable')}</Text>
          <Button label={t('copy')} onPress={() => void copy()} />
        </>
      ) : (
        <>
          <Text style={{ color: palette['text-muted'] }}>{t('recipient')}</Text>
          <TextInput
            value={number}
            onChangeText={(value) => {
              setNumber(value);
              setStatus('idle');
            }}
            keyboardType="phone-pad"
            autoComplete="tel"
            accessibilityLabel={t('recipient')}
            placeholder={t('placeholder')}
            placeholderTextColor={palette['text-muted']}
            style={[styles.input, { color: palette.text, borderColor: palette.border }]}
          />
          {recent.length > 0 ? (
            <View style={styles.recent} accessibilityLabel={t('recent')}>
              <Text style={{ color: palette['text-muted'] }}>{t('recent')}</Text>
              {recent.map((item) => (
                <Button
                  key={item}
                  label={item}
                  a11yLabel={t('useRecent', { number: item })}
                  onPress={() => {
                    setNumber(item);
                    setStatus('idle');
                  }}
                />
              ))}
            </View>
          ) : null}
          <Button label={t('send')} onPress={() => void send()} />
          <Button label={t('copy')} onPress={() => void copy()} />
        </>
      )}

      {status === 'invalid' ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('invalid')}
        </IconText>
      ) : null}
      {status === 'failed' ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('failed')}
        </IconText>
      ) : null}
      {status === 'cancelled' ? (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.text }}>
          {t('cancelled')}
        </Text>
      ) : null}
      {status === 'sent' ? (
        <IconText glyph="✓" accessibilityLiveRegion="polite" style={{ color: palette.text }}>
          {t('opened')}
        </IconText>
      ) : null}
      {status === 'copied' ? (
        <IconText glyph="✓" accessibilityLiveRegion="polite" style={{ color: palette.text }}>
          {t('copied')}
        </IconText>
      ) : null}
    </View>
  );
}

function Button({
  label,
  a11yLabel,
  onPress,
}: {
  label: string;
  a11yLabel?: string;
  onPress(): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      onPress={onPress}
      style={[styles.action, { backgroundColor: palette.surface, borderColor: palette.brand }]}
    >
      <Text style={{ color: palette.text, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 18,
  },
  recent: { gap: 8 },
  action: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

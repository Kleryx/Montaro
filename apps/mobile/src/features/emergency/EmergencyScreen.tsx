import { formatDecimal, toDMS, toUTM } from '@montaro/geo';
import { CONTACTS } from '@montaro/safety-data';
import { TOUCH_TARGET } from '@montaro/tokens';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { useIsOffline } from '@/lib/network';
import { usePreferences } from '@/providers/preferences';

import { EmergencyCardLink } from '../emergency-card/EmergencyCardLink';
import { SendSmsButton } from '../sms/SendSmsButton';
import { SosSignalButton } from '../sos-signal/SosSignalButton';
import { CallButton } from './CallButton';
import { ageMinutes, useEmergencyPosition, type StoredPosition } from './position';
import { useLandmarks } from './useLandmarks';

const AGE_TICK_MS = 30_000;

/** Offline emergency screen: call buttons, exact position, nearby landmarks, what to tell dispatch. */
export function EmergencyScreen(): ReactNode {
  const t = useTranslations('mobile-emergency');
  const { palette, locale } = usePreferences();
  const offline = useIsOffline();
  const { state, locate } = useEmergencyPosition();
  const [callFailed, setCallFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), AGE_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const position: StoredPosition | null =
    state.status === 'fix' || state.status === 'last-known' ? state.position : null;
  const landmarks = useLandmarks(position, locale, offline);

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.content}
      accessibilityLabel={t('title')}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('title')}
      </Text>

      <View style={styles.group}>
        {CONTACTS.map((contact) => (
          <CallButton
            key={contact.id}
            label={t(`contacts.${contact.id}.action`)}
            number={contact.phone}
            tel={contact.tel}
            onError={() => setCallFailed(true)}
          />
        ))}
        {callFailed ? (
          <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
            {t('call.failed')}
          </IconText>
        ) : null}
      </View>

      <Section title={t('position.title')}>
        {position === null ? (
          <PositionMessage state={state.status} onRetry={locate} />
        ) : (
          <>
            {state.status === 'last-known' ? (
              <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['warning-text'] }}>
                {t('position.lastKnown', { age: ageMinutes(position.timestamp, now) })}
              </IconText>
            ) : (
              <Text style={{ color: palette.text }}>{t('position.current')}</Text>
            )}
            <CoordinateRow label={t('position.decimal')} value={formatDecimal(position)} />
            <CoordinateRow label={t('position.dms')} value={toDMS(position)} />
            <CoordinateRow label={t('position.utm')} value={toUTM(position)} />
            <Text style={{ color: palette.text }}>
              {t('position.accuracy')}:{' '}
              {position.accuracy_m === null
                ? t('position.unknown')
                : t('position.meters', { value: Math.round(position.accuracy_m) })}
            </Text>
            <Text style={{ color: palette.text }}>
              {t('position.time')}:{' '}
              {new Date(position.timestamp).toLocaleTimeString(locale, {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </Text>
            <Text accessibilityRole="header" style={[styles.subtitle, { color: palette.text }]}>
              {t('landmarks.title')}
            </Text>
            {landmarks.status === 'loading' ? (
              <Text style={{ color: palette['text-muted'] }}>{t('landmarks.loading')}</Text>
            ) : landmarks.description.text === '' ? (
              <Text style={{ color: palette.text }}>{t('landmarks.none')}</Text>
            ) : (
              <Text style={{ color: palette.text }}>{landmarks.description.text}</Text>
            )}
          </>
        )}
      </Section>

      <Section title={t('guide.title')}>
        <Text style={[styles.guide, { color: palette.text }]}>{t('guide.text')}</Text>
      </Section>

      <View style={styles.group}>
        <SendSmsButton position={position} onRetryPosition={locate} />
        <EmergencyCardLink />
        <SosSignalButton />
      </View>
    </ScrollView>
  );
}

function PositionMessage({
  state,
  onRetry,
}: {
  state: 'idle' | 'locating' | 'denied' | 'unavailable' | 'fix' | 'last-known';
  onRetry(): void;
}): ReactNode {
  const t = useTranslations('mobile-emergency');
  const { palette } = usePreferences();
  if (state === 'locating' || state === 'idle') {
    return (
      <Text accessibilityLiveRegion="polite" style={{ color: palette['text-muted'] }}>
        {t('position.locating')}
      </Text>
    );
  }
  return (
    <>
      <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
        {state === 'denied' ? t('position.denied') : t('position.unavailable')}
      </IconText>
      <ActionButton label={t('position.retry')} onPress={onRetry} />
    </>
  );
}

function CoordinateRow({ label, value }: { label: string; value: string }): ReactNode {
  const t = useTranslations('mobile-emergency');
  const { palette } = usePreferences();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy(): Promise<void> {
    try {
      const ok = await Clipboard.setStringAsync(value);
      setStatus(ok ? 'copied' : 'failed');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={{ color: palette['text-muted'] }}>{label}</Text>
        <Text selectable style={[styles.coords, { color: palette.text }]}>
          {value}
        </Text>
        {status === 'copied' ? (
          <IconText glyph="✓" accessibilityLiveRegion="polite" style={{ color: palette.text }}>
            {t('share.copied')}
          </IconText>
        ) : null}
        {status === 'failed' ? (
          <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
            {t('share.copyFailed')}
          </IconText>
        ) : null}
      </View>
      <ActionButton
        label={t('share.copy')}
        a11yLabel={`${t('share.copy')}: ${label}`}
        onPress={() => void copy()}
      />
    </View>
  );
}

function ActionButton({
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

function Section({ title, children }: { title: string; children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View
      style={[styles.section, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text accessibilityRole="header" style={[styles.subtitle, { color: palette.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  title: { fontSize: 24, fontWeight: '700' },
  subtitle: { fontSize: 18, fontWeight: '700' },
  group: { gap: 12 },
  section: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, gap: 2 },
  coords: { fontSize: 18, fontWeight: '600' },
  guide: { fontSize: 18 },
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

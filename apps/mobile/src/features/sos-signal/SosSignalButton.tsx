import { CONTACTS } from '@montaro/safety-data';
import { TOUCH_TARGET } from '@montaro/tokens';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { CallButton } from '../emergency/CallButton';
import { useSosSignal } from './useSosSignal';

/** Light SOS signal: Morse SOS on the screen and the torch, after a flashing warning. */
export function SosSignalButton(): ReactNode {
  const t = useTranslations('mobile-sos-signal');
  const { palette } = usePreferences();
  const [permission, requestPermission] = useCameraPermissions();
  const [warning, setWarning] = useState(false);
  const [callFailed, setCallFailed] = useState(false);
  const { active, lit, reducedMotion, error, start, stop } = useSosSignal();

  const torchGranted = permission?.granted === true;
  const showScreen = active && !reducedMotion;
  const background = showScreen && lit ? '#FFFFFF' : '#000000';
  const foreground = showScreen && lit ? '#000000' : '#FFFFFF';

  async function confirm(): Promise<void> {
    setWarning(false);
    if (!torchGranted) {
      try {
        await requestPermission();
      } catch {
        // The signal still starts; the missing torch is reported on screen.
      }
    }
    start();
  }

  return (
    <View
      style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('title')}
      </Text>
      <Text style={{ color: palette.text }}>{t('explanation')}</Text>
      <Text style={{ color: palette.text }}>{t('notReplacement')}</Text>

      {warning ? (
        <View style={styles.group}>
          <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['warning-text'] }}>
            {t('warning')}
          </IconText>
          <Action label={t('confirm')} onPress={() => void confirm()} />
          <Action label={t('cancel')} onPress={() => setWarning(false)} />
        </View>
      ) : (
        <Action label={t('start')} onPress={() => setWarning(true)} />
      )}

      <Modal visible={active} animationType="none" onRequestClose={stop}>
        <View style={[styles.screen, { backgroundColor: background }]}>
          {torchGranted ? (
            <CameraView style={styles.camera} enableTorch={active && lit} facing="back" />
          ) : null}
          <Text accessibilityRole="header" style={[styles.screenTitle, { color: foreground }]}>
            {t('active')}
          </Text>
          {reducedMotion ? (
            <Text style={{ color: foreground }}>{t('reducedMotion')}</Text>
          ) : null}
          {!torchGranted ? (
            <IconText glyph="⚠" accessibilityRole="alert" style={{ color: foreground }}>
              {t('noTorch')}
            </IconText>
          ) : null}
          {error === 'brightness' ? (
            <IconText glyph="⚠" accessibilityRole="alert" style={{ color: foreground }}>
              {t('brightnessFailed')}
            </IconText>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('stop')}
            onPress={stop}
            style={styles.stop}
          >
            <Text style={styles.stopLabel}>{t('stop')}</Text>
          </Pressable>
          {CONTACTS.filter((contact) => contact.id === '112').map((contact) => (
            <CallButton
              key={contact.id}
              label={t('call112')}
              number={contact.phone}
              tel={contact.tel}
              onError={() => setCallFailed(true)}
            />
          ))}
          {callFailed ? (
            <IconText glyph="⚠" accessibilityRole="alert" style={{ color: foreground }}>
              {t('callFailed')}
            </IconText>
          ) : null}
        </View>
      </Modal>

      {error === 'brightness' && !active ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('brightnessFailed')}
        </IconText>
      ) : null}
    </View>
  );
}

function Action({ label, onPress }: { label: string; onPress(): void }): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.action, { backgroundColor: palette.surface, borderColor: palette.brand }]}
    >
      <Text style={{ color: palette.text, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
  group: { gap: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  screen: { flex: 1, padding: 24, gap: 16, justifyContent: 'center' },
  screenTitle: { fontSize: 24, fontWeight: '800' },
  camera: { width: 1, height: 1 },
  stop: {
    minHeight: 96,
    minWidth: TOUCH_TARGET,
    borderRadius: 16,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: '#B00020',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopLabel: { color: '#FFFFFF', fontSize: 32, fontWeight: '800' },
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

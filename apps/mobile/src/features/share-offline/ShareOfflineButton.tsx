import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { type ReactNode, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { ActionButton, Notice } from '@/features/trail/ui';
import { usePreferences } from '@/providers/preferences';

import { buildGpx, OSM_ATTRIBUTION, safeFileName } from './gpx';
import type { LonLat } from './polyline';
import { QrView } from './QrView';
import { routeToQrText } from './qr';
import { readLocalRoute } from './source';

type Problem = 'no_geometry' | 'share_unavailable' | 'share_failed';

/**
 * Sends a saved trail or plan to a friend without internet: as a GPX file through the system
 * share sheet (Bluetooth, AirDrop, Nearby Share) or as a QR code. Nothing goes through Muntaro
 * servers. A route that is not saved with its geometry on this phone is not guessed.
 */
export function ShareOfflineButton({ kind, id }: { kind: 'trail' | 'plan'; id: string }): ReactNode {
  const t = useTranslations('mobile-share-offline');
  const { palette } = usePreferences();
  const [problem, setProblem] = useState<Problem | 'qr_too_long' | null>(null);
  const [qr, setQr] = useState<{ text: string; name: string } | null>(null);

  const shareFile = async (): Promise<void> => {
    setProblem(null);
    const route = readLocalRoute(kind, id);
    if (!route) return setProblem('no_geometry');
    try {
      if (!(await Sharing.isAvailableAsync())) return setProblem('share_unavailable');
      const file = new File(Paths.cache, `${safeFileName(route.name)}.gpx`);
      file.create({ overwrite: true });
      file.write(buildGpx(route.name, route.lines));
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/gpx+xml',
        UTI: 'com.topografix.gpx',
        dialogTitle: t('gpx.dialogTitle'),
      });
    } catch {
      setProblem('share_failed');
    }
  };

  const showQr = (): void => {
    setProblem(null);
    const route = readLocalRoute(kind, id);
    if (!route) return setProblem('no_geometry');
    const lines = route.lines.map((line) => line.map((p): LonLat => [p[0]!, p[1]!]));
    const text = routeToQrText({ name: route.name, lines });
    if (text === null) return setProblem('qr_too_long');
    setQr({ text, name: route.name });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <ActionButton label={t('gpx.button')} onPress={() => void shareFile()} />
        <ActionButton label={t('qr.show')} onPress={showQr} />
      </View>
      {problem ? (
        <View accessibilityLiveRegion="polite">
          <Notice alert>{t(`errors.${problem}`)}</Notice>
        </View>
      ) : null}
      <Modal visible={qr !== null} animationType="slide" onRequestClose={() => setQr(null)}>
        <ScrollView
          style={{ backgroundColor: palette.bg }}
          contentContainerStyle={styles.modal}
        >
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {qr?.name}
          </Text>
          {qr ? <QrView text={qr.text} label={t('qr.label', { name: qr.name })} /> : null}
          <Text style={{ color: palette.text }}>{t('qr.hint')}</Text>
          <Text style={{ color: palette['text-muted'] }}>{OSM_ATTRIBUTION}</Text>
          <ActionButton label={t('close')} primary onPress={() => setQr(null)} />
        </ScrollView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modal: { padding: 16, gap: 16 },
  title: { fontSize: 22, fontWeight: '700' },
});

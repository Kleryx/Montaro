import { TOUCH_TARGET } from '@montaro/tokens';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { EMPTY_CARD, type EmergencyCard } from './card';
import { EmergencyCardEditor } from './EmergencyCardEditor';
import { RescuerView } from './RescuerView';
import { readCard } from './storage';

type Mode = 'closed' | 'edit' | 'rescuer';

/** Button on the emergency screen that opens the emergency card (edit form or "Show the rescuer"). */
export function EmergencyCardLink(): ReactNode {
  const t = useTranslations('mobile-emergency-card');
  const { palette } = usePreferences();
  const [mode, setMode] = useState<Mode>('closed');
  const [card, setCard] = useState<EmergencyCard>(EMPTY_CARD);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (mode === 'closed' || loaded) return;
    let active = true;
    readCard()
      .then((stored) => {
        if (active) setCard(stored);
      })
      .catch(() => active && setLoadFailed(true))
      .finally(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, [mode, loaded]);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('open')}
        onPress={() => setMode('edit')}
        style={[styles.action, { backgroundColor: palette.surface, borderColor: palette.brand }]}
      >
        <Text style={{ color: palette.text, fontWeight: '700' }}>{t('open')}</Text>
      </Pressable>
      <Modal
        visible={mode !== 'closed'}
        animationType="slide"
        onRequestClose={() => setMode('closed')}
      >
        {!loaded ? (
          <Text style={[styles.loading, { color: palette.text }]}>{t('loading')}</Text>
        ) : mode === 'rescuer' ? (
          <RescuerView card={card} onClose={() => setMode('edit')} />
        ) : (
          <EmergencyCardEditor
            initial={card}
            loadFailed={loadFailed}
            onSaved={setCard}
            onShow={() => setMode('rescuer')}
            onClose={() => setMode('closed')}
          />
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  action: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: { padding: 24, fontSize: 18 },
});

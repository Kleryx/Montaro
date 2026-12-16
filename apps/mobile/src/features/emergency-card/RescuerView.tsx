import { TOUCH_TARGET } from '@montaro/tokens';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { isCardEmpty, type EmergencyCard } from './card';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const KEEP_AWAKE_TAG = 'montaro-emergency-card';

/** Big text, maximum contrast; the screen stays on while this view is open. Empty fields are not shown. */
export function RescuerView({ card, onClose }: { card: EmergencyCard; onClose(): void }): ReactNode {
  const t = useTranslations('mobile-emergency-card');
  const [callFailed, setCallFailed] = useState(false);
  const [awakeFailed, setAwakeFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {
      if (!cancelled) setAwakeFailed(true);
    });
    return () => {
      cancelled = true;
      void deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, []);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>
        {t('rescuer.title')}
      </Text>
      {isCardEmpty(card) ? <Text style={styles.value}>{t('rescuer.empty')}</Text> : null}
      {card.name !== '' ? <Field label={t('fields.name')} value={card.name} /> : null}
      {card.bloodType !== null ? (
        <Field label={t('fields.bloodType')} value={card.bloodType} />
      ) : null}
      {card.notes !== '' ? <Field label={t('fields.notes')} value={card.notes} /> : null}
      {card.contacts.length > 0 ? (
        <View style={styles.field}>
          <Text style={styles.label}>{t('rescuer.contacts')}</Text>
          {card.contacts.map((contact) => (
            <Pressable
              key={`${contact.phone}-${contact.name}`}
              accessibilityRole="button"
              accessibilityLabel={t('rescuer.call', {
                name: contact.name === '' ? t('rescuer.unnamed') : contact.name,
                phone: contact.phone,
              })}
              onPress={() => {
                setCallFailed(false);
                Linking.openURL(`tel:${contact.phone}`).catch(() => setCallFailed(true));
              }}
              style={styles.contact}
            >
              <Text style={styles.value}>{contact.name === '' ? t('rescuer.unnamed') : contact.name}</Text>
              <Text style={styles.value}>{contact.phone}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {awakeFailed ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={styles.label}>
          {t('rescuer.awakeFailed')}
        </IconText>
      ) : null}
      {callFailed ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={styles.value}>
          {t('rescuer.callFailed')}
        </IconText>
      ) : null}
      <Text style={styles.label}>{t('privacy')}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('rescuer.close')}
        onPress={onClose}
        style={styles.close}
      >
        <Text style={styles.closeLabel}>{t('rescuer.close')}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Field({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <View style={styles.field} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BLACK },
  content: { padding: 20, gap: 20 },
  title: { color: WHITE, fontSize: 32, fontWeight: '800' },
  field: { gap: 6 },
  label: { color: WHITE, fontSize: 18, fontWeight: '600' },
  value: { color: WHITE, fontSize: 30, fontWeight: '800' },
  contact: {
    minHeight: TOUCH_TARGET,
    borderWidth: 3,
    borderColor: WHITE,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  close: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    borderWidth: 3,
    borderColor: WHITE,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeLabel: { color: WHITE, fontSize: 20, fontWeight: '700' },
});

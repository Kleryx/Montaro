import { TOUCH_TARGET } from '@montaro/tokens';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import {
  BLOOD_TYPES,
  MAX_CONTACTS,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  prepareCard,
  type CardProblem,
  type EmergencyCard,
} from './card';
import { deleteCard, writeCard } from './storage';
import { IconText } from '@/components/ui/StatusIcon';

type Status = 'idle' | 'saved' | 'save-failed' | 'delete-failed';

/** Form for the emergency card. Saves only to SecureStore on this phone. */
export function EmergencyCardEditor({
  initial,
  loadFailed,
  onSaved,
  onShow,
  onClose,
}: {
  initial: EmergencyCard;
  /** True when the saved card could not be read; the form stays empty and says so. */
  loadFailed: boolean;
  onSaved(card: EmergencyCard): void;
  onShow(): void;
  onClose(): void;
}): ReactNode {
  const t = useTranslations('mobile-emergency-card');
  const { palette } = usePreferences();
  const [draft, setDraft] = useState<EmergencyCard>(initial);
  const [problem, setProblem] = useState<CardProblem | null>(null);
  const [status, setStatus] = useState<Status>('idle');

  function change(next: EmergencyCard): void {
    setDraft(next);
    setProblem(null);
    setStatus('idle');
  }

  function setContact(index: number, patch: Partial<{ name: string; phone: string }>): void {
    change({
      ...draft,
      contacts: draft.contacts.map((contact, i) => (i === index ? { ...contact, ...patch } : contact)),
    });
  }

  async function save(): Promise<void> {
    const result = prepareCard(draft);
    if (!result.ok) {
      setProblem(result.problem);
      return;
    }
    try {
      await writeCard(result.card);
      setDraft(result.card);
      onSaved(result.card);
      setStatus('saved');
    } catch {
      setStatus('save-failed');
    }
  }

  async function remove(): Promise<void> {
    try {
      await deleteCard();
      change({ name: '', contacts: [], bloodType: null, notes: '' });
      onSaved({ name: '', contacts: [], bloodType: null, notes: '' });
    } catch {
      setStatus('delete-failed');
    }
  }

  const inputStyle = [styles.input, { color: palette.text, borderColor: palette.border }];

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('title')}
      </Text>
      <Text style={{ color: palette.text, fontWeight: '700' }}>{t('privacy')}</Text>
      {loadFailed ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('loadFailed')}
        </IconText>
      ) : null}

      <Text style={{ color: palette['text-muted'] }}>{t('fields.name')}</Text>
      <TextInput
        value={draft.name}
        onChangeText={(name) => change({ ...draft, name })}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="name"
        accessibilityLabel={t('fields.name')}
        style={inputStyle}
      />

      <Text accessibilityRole="header" style={[styles.subtitle, { color: palette.text }]}>
        {t('contacts.title')}
      </Text>
      {draft.contacts.map((contact, index) => (
        // Contacts have no stable id; the list only grows at the end or loses one item at a time.
        <View key={index} style={styles.contact}>
          <TextInput
            value={contact.name}
            onChangeText={(name) => setContact(index, { name })}
            maxLength={MAX_NAME_LENGTH}
            accessibilityLabel={t('contacts.nameLabel', { number: index + 1 })}
            placeholder={t('contacts.name')}
            placeholderTextColor={palette['text-muted']}
            style={inputStyle}
          />
          <TextInput
            value={contact.phone}
            onChangeText={(phone) => setContact(index, { phone })}
            keyboardType="phone-pad"
            autoComplete="tel"
            accessibilityLabel={t('contacts.phoneLabel', { number: index + 1 })}
            placeholder={t('contacts.phone')}
            placeholderTextColor={palette['text-muted']}
            style={inputStyle}
          />
          {problem?.kind === 'invalid-phone' && problem.index === index ? (
            <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
              {t('contacts.invalidPhone')}
            </IconText>
          ) : null}
          <Action
            label={t('contacts.remove', { number: index + 1 })}
            onPress={() => change({ ...draft, contacts: draft.contacts.filter((_, i) => i !== index) })}
          />
        </View>
      ))}
      {draft.contacts.length < MAX_CONTACTS ? (
        <Action
          label={t('contacts.add')}
          onPress={() => change({ ...draft, contacts: [...draft.contacts, { name: '', phone: '' }] })}
        />
      ) : (
        <Text style={{ color: palette['text-muted'] }}>{t('contacts.max', { max: MAX_CONTACTS })}</Text>
      )}

      <Text accessibilityRole="header" style={[styles.subtitle, { color: palette.text }]}>
        {t('fields.bloodType')}
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {BLOOD_TYPES.map((type) => {
          const selected = draft.bloodType === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={t('bloodTypeOption', { type })}
              onPress={() => change({ ...draft, bloodType: selected ? null : type })}
              style={[
                styles.chip,
                {
                  borderColor: palette.brand,
                  backgroundColor: selected ? palette.brand : palette.surface,
                },
              ]}
            >
              <Text style={{ color: selected ? palette['on-brand'] : palette.text, fontWeight: '700' }}>
                {selected ? '✓ ' : ''}
                {type}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={{ color: palette['text-muted'] }}>{t('fields.notes')}</Text>
      <TextInput
        value={draft.notes}
        onChangeText={(notes) => change({ ...draft, notes })}
        multiline
        maxLength={MAX_NOTES_LENGTH}
        accessibilityLabel={t('fields.notes')}
        placeholder={t('notesPlaceholder')}
        placeholderTextColor={palette['text-muted']}
        style={[inputStyle, styles.notes]}
      />
      <Text style={{ color: palette['text-muted'] }}>
        {t('notesCount', { count: draft.notes.length, max: MAX_NOTES_LENGTH })}
      </Text>

      {problem?.kind === 'too-large' ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('tooLarge')}
        </IconText>
      ) : null}
      {problem?.kind === 'notes-too-long' ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('notesTooLong', { max: MAX_NOTES_LENGTH })}
        </IconText>
      ) : null}
      {status === 'save-failed' ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('saveFailed')}
        </IconText>
      ) : null}
      {status === 'delete-failed' ? (
        <IconText glyph="⚠" accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {t('deleteFailed')}
        </IconText>
      ) : null}
      {status === 'saved' ? (
        <IconText glyph="✓" accessibilityLiveRegion="polite" style={{ color: palette.text }}>
          {t('saved')}
        </IconText>
      ) : null}

      <Action label={t('save')} onPress={() => void save()} />
      <Action label={t('show')} onPress={onShow} />
      <Action label={t('delete')} onPress={() => void remove()} />
      <Action label={t('close')} onPress={onClose} />
    </ScrollView>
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
  content: { padding: 16, gap: 8 },
  title: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 18,
  },
  notes: { minHeight: 120, textAlignVertical: 'top', paddingVertical: 8 },
  contact: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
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

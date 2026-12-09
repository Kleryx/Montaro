import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ApiError } from '@/lib/api';
import { usePreferences } from '@/providers/preferences';

import { Button } from '../recording/ui';
import { createGroup } from './api';
import { MAX_NAME_LENGTH, MAX_NOTES_LENGTH } from './schemas';
import { saveGroup } from './store';
import { Body, Field, Notice, Title, styles } from './ui';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const START = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/;

function idFrom(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && UUID.test(first) ? first : null;
}

/** "2026-12-24 08:30" in the phone's time zone -> ISO string, or `null` when it is not a date. */
export function parseStart(text: string): string | null {
  const match = START.exec(text.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const date = new Date(y, mo - 1, d, h, mi);
  const valid =
    date.getFullYear() === y &&
    date.getMonth() === mo - 1 &&
    date.getDate() === d &&
    date.getHours() === h &&
    date.getMinutes() === mi;
  return valid ? date.toISOString() : null;
}

export function CreateGroupScreen(): ReactNode {
  const t = useTranslations('mobile-roll-call');
  const { palette } = usePreferences();
  const params = useLocalSearchParams<{ planId?: string; trailId?: string }>();
  const planId = idFrom(params.planId);
  const trailId = idFrom(params.trailId);

  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [label, setLabel] = useState('');
  const [point, setPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function readPosition(): Promise<void> {
    setError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('denied');
      const fix = await Location.getCurrentPositionAsync({});
      setPoint({ lon: fix.coords.longitude, lat: fix.coords.latitude });
    } catch {
      setError(t('errors.position'));
    }
  }

  async function submit(): Promise<void> {
    setError(null);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_NAME_LENGTH) return setError(t('errors.nameRequired'));
    const startAt = parseStart(start);
    if (startAt === null) return setError(t('errors.dateInvalid'));
    setBusy(true);
    try {
      const group = await createGroup({
        name: trimmed,
        plan_id: planId,
        trail_id: trailId,
        start_at: startAt,
        meeting_point: point ? { ...point, label: label.trim() } : null,
        notes: notes.trim(),
      });
      await saveGroup(group);
      router.replace(`/group/${encodeURIComponent(group.id)}` as never);
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.code : 'failed';
      setError(code === 'unauthorized' ? t('errors.unauthorized') : t('errors.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Title>{t('screens.new')}</Title>
      <Body muted>{t('create.hint')}</Body>
      <Field label={t('create.name')} value={name} onChangeText={setName} maxLength={MAX_NAME_LENGTH} />
      <Field
        label={t('create.start')}
        value={start}
        onChangeText={setStart}
        placeholder="2026-12-24 08:30"
        autoCapitalize="none"
      />
      <Body>{t('create.meeting')}</Body>
      <Button label={t('create.useMyPosition')} kind="secondary" onPress={() => void readPosition()} />
      {point ? (
        <>
          <Notice prefix="✓">{t('create.positionSet')}</Notice>
          <Field label={t('create.meetingLabel')} value={label} onChangeText={setLabel} maxLength={120} />
        </>
      ) : null}
      {planId ? <Body muted>{t('create.plan')}</Body> : null}
      {trailId ? <Body muted>{t('create.trail')}</Body> : null}
      <Field label={t('create.notes')} value={notes} onChangeText={setNotes} multiline maxLength={MAX_NOTES_LENGTH} />
      {error ? <Notice kind="error" prefix="!">{error}</Notice> : null}
      <View>
        <Button label={t('create.submit')} onPress={() => void submit()} disabled={busy} />
      </View>
    </ScrollView>
  );
}


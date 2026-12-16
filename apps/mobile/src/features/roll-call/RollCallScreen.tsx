import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { Button, Choice } from '../recording/ui';
import { useGroup } from './hooks';
import { splitMarks, submitRollCall, type Mark, type SubmitOutcome } from './rollCall';
import { Body, Notice, Title, go, styles } from './ui';

/** Present/absent for every member at a checkpoint. It works without a connection. */
export function RollCallScreen(): ReactNode {
  const params = useLocalSearchParams<{ id?: string; checkpointId?: string }>();
  const groupId = typeof params.id === 'string' ? params.id : '';
  const checkpointId = typeof params.checkpointId === 'string' ? params.checkpointId : '';
  const t = useTranslations('mobile-roll-call');
  const { palette } = usePreferences();
  const { data: group } = useGroup(groupId);
  const [marks, setMarks] = useState<Record<string, Mark | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<{ outcome: SubmitOutcome; absent: number } | null>(null);

  const checkpoint = group?.checkpoints.find((item) => item.id === checkpointId) ?? null;
  if (!group || !checkpoint) {
    return (
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
        <Body muted>{t('common.loading')}</Body>
        <Button label={t('common.back')} kind="secondary" onPress={() => go('/group')} />
      </ScrollView>
    );
  }

  const split = splitMarks(group.members, marks);

  async function submit(): Promise<void> {
    if (!group || !checkpoint || split.unmarked > 0) return;
    setBusy(true);
    setFailed(false);
    try {
      const { outcome } = await submitRollCall({
        groupId: group.id,
        checkpointId: checkpoint.id,
        presentUserIds: split.present,
        absentUserIds: split.absent,
      });
      setResult({ outcome, absent: split.absent.length });
    } catch {
      // Nothing was saved: the marks stay on screen so the user can try again.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
        <Title>{t('rollCall.title', { point: checkpoint.name })}</Title>
        <Notice
          kind={result.outcome === 'failed' || result.outcome === 'unauthorized' ? 'error' : 'info'}
          prefix={result.outcome === 'sent' ? '✓' : 'ⓘ'}
        >
          {t(`rollCall.result.${result.outcome}`)}
        </Notice>
        {result.absent > 0 ? (
          <View style={{ gap: 10 }}>
            <Notice kind="error" prefix="!">
              {t('rollCall.missing', { count: result.absent })}
            </Notice>
            <Body>{t('rollCall.missingHint')}</Body>
            <Button label={t('rollCall.emergency')} kind="danger" onPress={() => go('/emergency')} />
          </View>
        ) : (
          <Notice prefix="✓">{t('rollCall.complete')}</Notice>
        )}
        <Button label={t('rollCall.done')} kind="secondary" onPress={() => go(`/group/${encodeURIComponent(group.id)}`)} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
      <Title>{t('rollCall.title', { point: checkpoint.name })}</Title>
      {group.members.length === 0 ? <Body muted>{t('rollCall.empty')}</Body> : null}
      {group.members.map((member) => {
        const mark = marks[member.user_id];
        const status = mark
          ? t(mark === 'present' ? 'rollCall.markedPresent' : 'rollCall.markedAbsent', { name: member.display_name })
          : t('rollCall.notMarked', { name: member.display_name });
        return (
          <View
            key={member.user_id}
            accessibilityLabel={status}
            style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>{member.display_name}</Text>
            <View accessibilityRole="radiogroup" style={styles.row}>
              <Choice
                label={t('rollCall.present')}
                selected={mark === 'present'}
                onPress={() => setMarks({ ...marks, [member.user_id]: 'present' })}
              />
              <Choice
                label={t('rollCall.absent')}
                selected={mark === 'absent'}
                onPress={() => setMarks({ ...marks, [member.user_id]: 'absent' })}
              />
            </View>
          </View>
        );
      })}
      {split.unmarked > 0 ? <Body muted>{t('rollCall.remaining', { count: split.unmarked })}</Body> : null}
      {failed ? <Notice kind="error" prefix="!">{t('errors.failed')}</Notice> : null}
      <Button
        label={busy ? t('rollCall.saving') : t('rollCall.submit')}
        onPress={() => void submit()}
        disabled={busy || split.unmarked > 0 || group.members.length === 0}
      />
    </ScrollView>
  );
}

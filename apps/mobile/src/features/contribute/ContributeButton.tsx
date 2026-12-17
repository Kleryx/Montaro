import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useDeviceInsets } from '@/lib/insets';
import { useTranslations } from 'use-intl';

import { useMe } from '@/features/auth/session';
import { flagIcon } from '@/features/hub/icons';
import { ActionButton, Notice, Section } from '@/features/trail/ui';
import { usePreferences } from '@/providers/preferences';

import type { SubmitOutcome } from './api';
import { PhotoForm, ReportForm, ReviewForm } from './Forms';
import { discardTask, flushTasks, retryTask } from './photos';
import { usePendingTasks } from './usePendingTasks';

type Mode = 'menu' | 'review' | 'report' | 'photo';
type Done = { outcome: SubmitOutcome; kind: 'review' | 'report' | 'photo' };

/** The „Contribute” button of the trail page: a sheet with a review, a report or a photo. */
export function ContributeButton({ slug, trailId }: { slug: string; trailId: string }): ReactNode {
  const t = useTranslations('mobile-contribute');
  const tTrail = useTranslations('mobile-trail');
  const { palette } = usePreferences();
  const router = useRouter();
  const insets = useDeviceInsets();
  const me = useMe();
  const tasks = usePendingTasks();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('menu');
  const [done, setDone] = useState<Done | null>(null);

  const close = (): void => {
    setOpen(false);
    setMode('menu');
  };
  const finish = (outcome: SubmitOutcome, kind: Done['kind']): void => {
    setDone({ outcome, kind });
    setMode('menu');
  };

  const resultText = (value: Done): string => {
    if (value.outcome === 'queued') return t('result.queued');
    return t(`result.${value.kind}Sent`);
  };

  const failed = tasks.filter((task) => task.error !== null);
  const waiting = tasks.length - failed.length;
  const signedIn = !!me.data;

  return (
    <>
      <ActionButton
        label={tTrail('actions.contribute')}
        icon={flagIcon}
        onPress={() => {
          setDone(null);
          setOpen(true);
        }}
      />
      <Modal visible={open} animationType="slide" onRequestClose={close} accessibilityViewIsModal>
        <View style={[styles.sheet, { backgroundColor: palette.bg, paddingTop: insets.top + 8 }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
              {t('sheet.title')}
            </Text>
            <ActionButton
              label={mode === 'menu' ? t('sheet.close') : t('sheet.back')}
              onPress={mode === 'menu' ? close : () => setMode('menu')}
            />
          </View>
          <ScrollView
            contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
            keyboardShouldPersistTaps="handled"
          >
            {!signedIn ? (
              <Section>
                <Notice>{t('sheet.signIn')}</Notice>
                <ActionButton
                  primary
                  label={t('sheet.login')}
                  onPress={() => {
                    close();
                    router.push('/login');
                  }}
                />
              </Section>
            ) : mode === 'menu' ? (
              <Section>
                {done ? (
                  <View accessibilityLiveRegion="polite">
                    <Notice glyph={done.outcome === 'queued' ? '⏳' : '✓'}>{resultText(done)}</Notice>
                    {done.outcome === 'queued' ? <Text style={{ color: palette['text-muted'] }}>{t('result.queuedHint')}</Text> : null}
                  </View>
                ) : null}
                {(['review', 'report', 'photo'] as const).map((option) => (
                  <View key={option}>
                    <ActionButton
                      primary
                      label={t(`sheet.options.${option}`)}
                      hint={t(`sheet.optionsHint.${option}`)}
                      onPress={() => {
                        setDone(null);
                        setMode(option);
                      }}
                    />
                    <Text style={[styles.hint, { color: palette['text-muted'] }]}>
                      {t(`sheet.optionsHint.${option}`)}
                    </Text>
                  </View>
                ))}
                {waiting > 0 ? <Notice glyph="⏳">{t('result.pendingTasks', { count: waiting })}</Notice> : null}
                {failed.map((task) => (
                  <View key={task.id}>
                    <Notice alert>
                      {t('errors.taskFailed', { message: task.error?.message ?? '' })}
                    </Notice>
                    <View style={styles.row}>
                      <ActionButton
                        label={t('errors.retry')}
                        onPress={() => void retryTask(task.id).then(() => flushTasks()).catch(() => undefined)}
                      />
                      <ActionButton
                        label={t('errors.discard')}
                        onPress={() => void discardTask(task.id)}
                      />
                    </View>
                  </View>
                ))}
              </Section>
            ) : mode === 'review' ? (
              <ReviewForm slug={slug} trailId={trailId} onDone={finish} />
            ) : mode === 'report' ? (
              <ReportForm slug={slug} trailId={trailId} onDone={finish} />
            ) : (
              <PhotoForm slug={slug} trailId={trailId} onDone={finish} />
            )}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 22, fontWeight: '700', flexShrink: 1 },
  body: { gap: 16, paddingTop: 16 },
  hint: { fontSize: 14, marginTop: 4 },
  row: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
